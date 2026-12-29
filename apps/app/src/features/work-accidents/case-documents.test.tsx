import type { WorkAccidentCase } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiHttpError } from '@/api/http';
import { bodiesOf, installFetchMock, requestsTo } from '@/test/api';
import {
  caseDocumentRecord,
  type CaseDocumentsRecord,
  caseRevisionRecord,
  memberUserId,
  noCaseDocuments,
  workAccidentCaseRecord,
} from '@/test/work-accident-fixture';
import {
  type CaseAnswer,
  mockWorkAccidentCase,
  openWorkAccidentPage,
  workAccidentCasePage,
  workAccidentCasePath,
  workAccidentStep,
} from '@/test/work-accident-page';

import { caseDocumentFailure, dossierFailures } from './case-documents';

const saveEditor = vi.hoisted(() => vi.fn(async () => null));

vi.mock('@/features/documents/document-editor', async () => {
  const { useEffect, useImperativeHandle } = await import('react');
  return {
    default: function FakeEditor(props: {
      editable: boolean;
      handle: React.Ref<{ save: typeof saveEditor }>;
      actions: React.ReactNode;
      onReady: () => void;
    }) {
      useImperativeHandle(props.handle, () => ({ save: saveEditor }), []);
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

const casePath = workAccidentCasePath;
const documentsPath = `${casePath}/documents`;
const now = new Date('2026-12-08T09:00:00Z');
const documentId = '6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f';
const draftId = '5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e';
const issuedId = '8e9f0a1b-2c3d-4e4f-9a5b-6c7d8e9f0a1b';
const fileId = '11111111-1111-4111-8111-111111111111';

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
  answers: Record<string, CaseAnswer> = {}
) {
  mockWorkAccidentCase(accident, { answers, documents });
}

const documentLine = (within: HTMLElement, type: string) =>
  [...within.querySelectorAll<HTMLElement>('[data-testid="work-accident-document"]')].find(
    (line) => line.dataset.type === type
  )!;

async function openPage() {
  const user = await openWorkAccidentPage();
  await waitFor(() => expect(requestsTo(documentsPath)).not.toHaveLength(0));
  await waitFor(() => expect(screen.queryAllByText('Se încarcă…')).toEqual([]));
  return user;
}

async function openStep(user: ReturnType<typeof userEvent.setup>, key: string) {
  const item = workAccidentStep(key);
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
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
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
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
    expect(line.dataset.state).toBe('draft');
    expect(within(line).getByTestId('work-accident-document-open').getAttribute('href')).toBe(
      `${workAccidentCasePage}/documente/${documentId}`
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
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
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
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
    await user.click(within(line).getByTestId('work-accident-document-menu'));
    await user.click(await screen.findByTestId('work-accident-document-edit-issued'));
    await waitFor(() => expect(requestsTo(draftPath, 'POST')).toHaveLength(1));
    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('false');
    expect(screen.getByTestId('editor-start-draft')).toBeTruthy();
  });

  it('offers only reading and downloading on a closed case', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [
        {
          ...caseDocumentRecord('accident_communication', [caseRevisionRecord()]),
          editable: false,
        },
      ],
    };
    const downloadPath = `${documentsPath}/${documentId}/revisions/${draftId}/download`;
    mockCase(
      workAccidentCaseRecord({ ending: 'registered', closedAt: now.toISOString() }, { now }),
      documents,
      {
        [`GET ${downloadPath}`]: () =>
          Response.json({ url: 'https://files.example.test/comunicare.docx', fileName: 'c.docx' }),
        'GET /comunicare.docx': () => new Response('PK'),
      }
    );
    const user = await openPage();
    await openStep(user, 'communication');
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
    expect(within(line).queryByTestId('work-accident-document-issue')).toBeNull();
    expect(within(line).getByTestId('work-accident-document-open').textContent).toBe('Deschide');
    await user.click(within(line).getByTestId('work-accident-document-menu'));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['Descarcă Word (ciornă)']);
    await user.keyboard('{Escape}');
    await user.click(within(line).getByTestId('work-accident-document-open'));
    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('false');
    expect(screen.queryByTestId('editor-built-from-data')).toBeNull();
    expect(screen.queryByTestId('editor-start-draft')).toBeNull();
    expect(screen.queryByTestId('editor-save')).toBeNull();
    const downloaded = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    saveEditor.mockClear();
    await user.click(screen.getByTestId('editor-download'));
    expect(downloaded).toHaveBeenCalledOnce();
    expect(saveEditor).not.toHaveBeenCalled();
    downloaded.mockRestore();
  });

  it('opens the draft already started by another editor', async () => {
    const issued = caseRevisionRecord({ id: issuedId, status: 'issued' });
    const communication = caseDocumentRecord('accident_communication', [issued]);
    const documents = { ...noCaseDocuments(), documents: [communication] };
    const draftPath = `${documentsPath}/${documentId}/revisions/${issuedId}/draft`;
    mockCase(workAccidentCaseRecord({}, { now }), documents, {
      [`POST ${draftPath}`]: () => {
        communication.revisions.push(caseRevisionRecord());
        return refusal('draft_exists');
      },
      [`GET ${documentsPath}/${documentId}/revisions/${draftId}/download`]: () =>
        Response.json({ url: 'https://files.example.test/comunicare.docx', fileName: 'c.docx' }),
      'GET /comunicare.docx': () => new Response('PK'),
    });
    const user = await openPage();
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
    await user.click(within(line).getByTestId('work-accident-document-menu'));
    await user.click(await screen.findByTestId('work-accident-document-edit-issued'));
    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('true');
  });

  it('offers a retry instead of generation when the documents failed to load', async () => {
    const edited = caseRevisionRecord({ editedAt: now.toISOString() });
    const communication = caseDocumentRecord('accident_communication', [edited]);
    let unavailable = true;
    mockCase(workAccidentCaseRecord({}, { now }), noCaseDocuments(), {
      [`GET ${documentsPath}`]: () =>
        unavailable
          ? Response.json({ error: 'service_unavailable', message: 'Unavailable' }, { status: 503 })
          : Response.json({ ...noCaseDocuments(), documents: [communication] }),
    });
    const user = await openPage();
    const line = documentLine(workAccidentStep('communication'), 'accident_communication');
    expect(line.dataset.state).toBe('error');
    expect(within(line).queryByTestId('work-accident-document-generate')).toBeNull();
    expect(within(line).queryByText('Negenerat')).toBeNull();
    expect(within(screen.getByTestId('work-accident-opis')).queryByRole('table')).toBeNull();

    const dossier = within(await openStep(user, 'dossier_to_itm')).getByTestId(
      'work-accident-dossier'
    );
    expect(await within(dossier).findByTestId('work-accident-documents-load-error')).toBeTruthy();
    expect(within(dossier).queryByTestId('work-accident-dossier-generate')).toBeNull();

    await user.click(
      within(workAccidentStep('communication')).getByTestId('work-accident-step-send')
    );
    const dialog = await screen.findByTestId('work-accident-sending');
    expect(await within(dialog).findByTestId('work-accident-documents-load-error')).toBeTruthy();
    expect(within(dialog).queryByTestId('sending-cover-letter-generate')).toBeNull();
    expect(within(dialog).getByTestId<HTMLButtonElement>('sending-save').disabled).toBe(true);
    await user.click(within(dialog).getByText('Renunță'));

    unavailable = false;
    await user.click(within(line).getByRole('button', { name: 'Încearcă din nou' }));
    await user.click(await within(line).findByTestId('work-accident-document-menu'));
    await user.click(await screen.findByTestId('work-accident-document-regenerate'));
    expect(await screen.findByText('Generezi documentul din nou?')).toBeTruthy();
    expect(requestsTo(`${documentsPath}/accident_communication/generate`, 'POST')).toHaveLength(0);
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
        expectedUpdatedAt: accident.updatedAt,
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

  it('links incomplete, duplicate and blank chair errors to their rows', async () => {
    mockCase(accident);
    const user = await openPage();
    const item = await openStep(user, 'commission_decision');
    await user.click(within(item).getByTestId('work-accident-commission-edit'));
    const dialog = await screen.findByTestId('work-accident-commission-dialog');
    const [named, teammate, repeated] = within(dialog).getAllByTestId('commission-row');
    expect(within(dialog).getByTestId('commission-too-small').textContent).toContain('Art. 116');
    await user.selectOptions(within(named!).getByTestId('commission-kind'), 'named');
    const title = within(named!).getByTestId<HTMLInputElement>('commission-title');
    expect(title.required).toBe(false);
    await user.click(within(named!).getByTestId('commission-chair'));
    expect(title.required).toBe(true);
    await user.selectOptions(within(teammate!).getByTestId('commission-user'), memberUserId);
    await user.selectOptions(within(repeated!).getByTestId('commission-user'), memberUserId);
    await user.click(within(dialog).getByTestId('commission-save'));

    const rowError = (row: HTMLElement) =>
      document.getElementById(row.getAttribute('aria-describedby') ?? '')?.textContent;
    expect(rowError(named!)).toBe('Completează rândul ales pentru președinte.');
    expect(rowError(repeated!)).toBe('Acest membru al echipei este deja ales.');
    await user.type(within(named!).getByTestId('commission-name'), 'Ioana Petrescu');
    expect(rowError(named!)).toBe('Scrie numele și funcția.');
    expect(requestsTo(`${casePath}/commission`, 'PUT')).toHaveLength(0);
  });

  it('keeps the saved name of a team member absent from the roster', async () => {
    mockCase({
      ...accident,
      commission: [
        {
          id: documentId,
          sortOrder: 0,
          role: 'chair',
          displayName: 'Ioana Petrescu',
          person: { type: 'organization_member', userId: issuedId },
        },
      ],
    });
    const user = await openPage();
    const item = await openStep(user, 'commission_decision');
    await user.click(within(item).getByTestId('work-accident-commission-edit'));
    const dialog = await screen.findByTestId('work-accident-commission-dialog');
    expect(
      within(dialog).getByRole<HTMLOptionElement>('option', { name: 'Ioana Petrescu' }).selected
    ).toBe(true);
  });

  it('asks the user to reopen the commission dialog after a version conflict', async () => {
    mockCase(accident, noCaseDocuments(), {
      [`PUT ${casePath}/commission`]: () => refusal('work_accident_changed'),
    });
    const user = await openPage();
    const item = await openStep(user, 'commission_decision');
    await user.click(within(item).getByTestId('work-accident-commission-edit'));
    const dialog = await screen.findByTestId('work-accident-commission-dialog');
    await user.click(within(dialog).getByTestId('commission-save'));
    expect((await within(dialog).findByTestId('commission-error')).textContent).toContain(
      'Închide fereastra și deschide-o din nou'
    );
    expect(bodiesOf(`${casePath}/commission`, 'PUT')).toEqual([
      { expectedUpdatedAt: accident.updatedAt, members: [] },
    ]);
  });
});

describe('a sending with documents', () => {
  const communication = caseDocumentRecord('accident_communication', [
    caseRevisionRecord({ id: issuedId, status: 'issued', issuedAt: now.toISOString() }),
  ]);
  const letterId = 'c0d0e0f0-0a1b-4c2d-9e3f-4a5b6c7d8e9f';
  const letterDraft = caseRevisionRecord();
  const letterIssued = caseRevisionRecord({ status: 'issued', issuedAt: now.toISOString() });
  const oldLetter = caseRevisionRecord({
    id: 'a0b0c0d0-0a1b-4c2d-9e3f-4a5b6c7d8e9f',
    status: 'issued',
  });
  const letter = (revisions: (typeof letterDraft)[]) => ({
    ...caseDocumentRecord('accident_cover_letter', revisions),
    id: letterId,
    coverLetterDraftVersion: revisions.some(({ status }) => status === 'draft')
      ? letterId
      : undefined,
  });
  const generatePath = `${documentsPath}/accident_cover_letter/generate`;
  const sendPath = `${casePath}/sendings`;

  async function sendingWith(initial = [oldLetter], answers: Record<string, CaseAnswer> = {}) {
    const accident = workAccidentCaseRecord({}, { now });
    const documents = { ...noCaseDocuments(), documents: [communication, letter(initial)] };
    mockCase(accident, documents, {
      [`POST ${generatePath}`]: () => {
        const draft = letter([letterDraft, oldLetter]);
        documents.documents[1] = draft;
        return Response.json({ document: draft });
      },
      [`POST ${documentsPath}/${letterId}/revisions/${draftId}/issue`]: () => {
        const issued = letter([letterIssued]);
        documents.documents[1] = issued;
        return Response.json({ document: issued });
      },
      [`POST ${sendPath}`]: () => Response.json({ sending: null }, { status: 201 }),
      [`PATCH ${casePath}/steps/communication`]: () => Response.json({ case: accident }),
      ...answers,
    });
    const user = await openPage();
    const openSending = async () => {
      await user.click(
        within(workAccidentStep('communication')).getByTestId('work-accident-step-send')
      );
      return within(await screen.findByTestId('work-accident-sending'));
    };
    return { user, openSending };
  }

  it('issues a cover letter in the dialog and links it along with the checked communication', async () => {
    const { user, openSending } = await sendingWith();
    const dialog = await openSending();
    const document = dialog.getByTestId('sending-document');
    expect(document.getAttribute('aria-checked')).toBe('true');
    await user.click(dialog.getByTestId('sending-cover-letter-generate'));
    await user.click(await dialog.findByTestId('sending-cover-letter-issue'));
    await waitFor(() => expect(dialog.getAllByTestId('sending-document')).toHaveLength(2));
    expect(dialog.getAllByTestId('sending-document')[1]!.getAttribute('aria-checked')).toBe('true');
    expect(bodiesOf(generatePath, 'POST')).toEqual([
      {
        sending: {
          type: 'planned',
          step: 'communication',
          recipient: expect.any(String),
          documentRevisionIds: [issuedId],
          evidenceFileIds: [],
        },
      },
    ]);
    await user.click(dialog.getByTestId('sending-save'));
    await waitFor(() =>
      expect(bodiesOf(sendPath, 'POST')).toEqual([
        expect.objectContaining({ documentRevisionIds: [issuedId, draftId], evidenceFileIds: [] }),
      ])
    );
  });

  it('keeps the notice about text to fill in after downloading the Word draft', async () => {
    const linkPath = `${documentsPath}/${letterId}/revisions/${draftId}/download`;
    const { user, openSending } = await sendingWith([oldLetter], {
      [`POST ${documentsPath}/${letterId}/revisions/${draftId}/issue`]: () =>
        refusal('unfilled_text'),
      [`GET ${linkPath}`]: () =>
        Response.json({ url: 'https://files.example.test/scrisoare.docx', fileName: 's.docx' }),
      'GET /scrisoare.docx': () => new Response('PK'),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    const dialog = await openSending();
    await user.click(dialog.getByTestId('sending-cover-letter-generate'));
    await user.click(await dialog.findByTestId('sending-cover-letter-issue'));
    await dialog.findByTestId('sending-cover-letter-unfilled');
    await user.click(dialog.getByTestId('sending-cover-letter-download'));
    await waitFor(() => expect(requestsTo(linkPath)).toHaveLength(1));
    await waitFor(() =>
      expect(dialog.getByTestId('sending-cover-letter-download').hasAttribute('disabled')).toBe(
        false
      )
    );
    expect(dialog.getByTestId('sending-cover-letter-unfilled')).toBeTruthy();
  });

  it('refuses to issue an abandoned draft or one generated for another selection', async () => {
    const { user, openSending } = await sendingWith([letterDraft, oldLetter]);
    const stale = 'Bifele s-au schimbat; generează scrisoarea din nou.';
    const dialog = await openSending();
    expect(dialog.getByText(stale)).toBeTruthy();
    expect(dialog.queryByTestId('sending-cover-letter-issue')).toBeNull();
    await user.click(dialog.getByTestId('sending-cover-letter-generate'));
    await dialog.findByTestId('sending-cover-letter-issue');
    await user.click(dialog.getByTestId('sending-document'));
    expect(dialog.getByText(stale)).toBeTruthy();
    expect(dialog.queryByTestId('sending-cover-letter-issue')).toBeNull();
    await user.click(dialog.getByTestId('sending-document'));
    await user.click(dialog.getByTestId('sending-cover-letter-issue'));
    await waitFor(() => expect(dialog.getAllByTestId('sending-document')).toHaveLength(2));
    await user.type(dialog.getByTestId('sending-recipient'), ' – registratură');
    expect(dialog.getByText(stale)).toBeTruthy();
    expect(dialog.getAllByTestId('sending-document')).toHaveLength(1);
    await user.click(dialog.getByTestId('sending-save'));
    await waitFor(() =>
      expect(bodiesOf(sendPath, 'POST')).toEqual([
        expect.objectContaining({ documentRevisionIds: [issuedId] }),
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
          purpose: null,
          reportNumber: null,
          reportReceivedOn: null,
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
    ['dossier_too_large', false],
    ['dossier_stale', true],
  ] as const)('says why generating was refused for %s', async (reason, regenerates) => {
    mockCase(ended, missing, {
      [`POST ${documentsPath}/accident_dossier/generate`]: () => refusal(reason),
    });
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    await user.click(within(item).getByTestId('work-accident-dossier-generate'));
    const error = await within(item).findByTestId('work-accident-dossier-error');
    expect(error.textContent).toContain(dossierFailures[reason]);
    expect(Boolean(within(error).queryByTestId('work-accident-dossier-regenerate'))).toBe(
      regenerates
    );
  });

  it('disables issuing after changing an evidence section', async () => {
    mockCase(ended, {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('accident_dossier', [caseRevisionRecord({ hasPdf: true })])],
    });
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    const issue = within(item).getByTestId<HTMLButtonElement>('work-accident-dossier-issue');
    expect(issue.disabled).toBe(false);
    await user.selectOptions(within(item).getByTestId('work-accident-dossier-section'), 'r');
    expect(issue.disabled).toBe(true);
    expect(within(item).getByText('Ai schimbat secțiunile; regenerează dosarul.')).toBeTruthy();
    await user.selectOptions(within(item).getByTestId('work-accident-dossier-section'), 'd');
    expect(issue.disabled).toBe(false);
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
        stale: true,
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
    expect(
      within(opis).getByText('Opisul afișat este cel din ultimul dosar generat.')
    ).toBeTruthy();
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
      dossierItems: [
        {
          kind: 'document',
          id: 'accident_dossier_index',
          section: 'a',
          title: 'Opisul dosarului',
          typeKey: 'accident_dossier_index',
        },
        {
          kind: 'document',
          id: 'accident_investigation_report',
          section: 'b',
          title: 'Procesul-verbal de cercetare',
          typeKey: 'accident_investigation_report',
        },
        {
          kind: 'document',
          id: 'accident_scene_note',
          section: 'c',
          title: 'Nota de constatare la fața locului',
          typeKey: 'accident_scene_note',
        },
        {
          kind: 'evidence',
          id: fileId,
          section: 'd',
          title: 'rampa.jpg',
          fileId,
        },
        {
          kind: 'training',
          id: 'training-1',
          section: 'k',
          title: 'Fișa individuală de instruire SSM – Andrei Mihăilescu',
          ready: true,
        },
        {
          kind: 'missing',
          id: 'n',
          section: 'n',
          title: 'Certificatele de concediu medical',
          reason: 'missing',
        },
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
    expect(state('Fișa individuală de instruire SSM')).toBe('Din fișele semnate');
    expect(state('Certificatele de concediu medical')).toBe('Lipsește');
  });

  it('shows the dossier panel and route-specific opis on a minor case requested by ITM', async () => {
    const minorReportId = '22222222-2222-4222-8222-222222222222';
    const minor = workAccidentCaseRecord(
      {
        minorDossierRequested: true,
        minorStatementsTaken: false,
        victims: [
          {
            ...ended.victims[0]!,
            consequence: 'minor',
          },
        ],
        files: [
          {
            id: minorReportId,
            replacesId: null,
            fileName: 'Proces-verbal accident ușor.pdf',
            explanation: 'Procesul-verbal al accidentului ușor',
            dossierSection: null,
            purpose: 'minor_report',
            reportNumber: null,
            reportReceivedOn: null,
            mimeType: 'application/pdf',
            sizeBytes: 1200,
            uploadedBy: null,
            state: 'ready',
            lockedAt: null,
            createdAt: '2026-12-07T11:00:00.000Z',
          },
          ended.files[0]!,
        ],
      },
      { now, records: [communicated] }
    );
    mockCase(
      minor,
      {
        ...noCaseDocuments(),
        documents: [caseDocumentRecord('accident_dossier', [caseRevisionRecord({ hasPdf: true })])],
        dossierItems: [
          {
            kind: 'document',
            id: 'accident_dossier_index',
            section: 'a',
            title: 'Opisul dosarului',
            typeKey: 'accident_dossier_index',
          },
          {
            kind: 'evidence',
            id: minorReportId,
            section: 'b',
            title: 'Proces-verbal accident ușor.pdf',
            fileId: minorReportId,
          },
          {
            kind: 'evidence',
            id: fileId,
            section: 'd',
            title: 'rampa.jpg',
            fileId,
          },
          {
            kind: 'document',
            id: 'accident_communication',
            section: 'g',
            title: 'Comunicarea evenimentului (anexa 13)',
            typeKey: 'accident_communication',
          },
        ],
      },
      {
        [`POST ${documentsPath}/accident_dossier/generate`]: generated('accident_dossier'),
      }
    );
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    const panel = within(item).getByTestId('work-accident-dossier');
    expect(within(panel).getAllByTestId('work-accident-dossier-section')).toHaveLength(1);
    expect(
      within(panel).getByTestId<HTMLButtonElement>('work-accident-dossier-issue').disabled
    ).toBe(false);
    await user.click(within(panel).getByTestId('work-accident-dossier-generate'));
    await waitFor(() =>
      expect(bodiesOf(`${documentsPath}/accident_dossier/generate`, 'POST')).toEqual([
        { dossierEvidence: [{ fileId, section: 'd' }] },
      ])
    );

    const opis = screen.getByTestId('work-accident-opis');
    expect(opis.textContent).toContain('Proces-verbal accident ușor.pdf');
    expect(opis.textContent).toContain('Comunicarea evenimentului (anexa 13)');
    expect(opis.textContent).not.toContain('Procesul-verbal de cercetare');
    expect(opis.textContent).not.toContain('Nota de constatare');
    expect(opis.textContent).not.toContain('Decizia de numire a comisiei');
  });
});

describe('the message for a refused case document', () => {
  it.each(Object.entries(dossierFailures))('explains %s', (reason, message) => {
    expect(caseDocumentFailure(new ApiHttpError(409, { reason }), 'Eroare.')).toBe(message);
  });

  it('falls back for a reason it does not know', () => {
    expect(caseDocumentFailure(new ApiHttpError(409, { reason: 'other' }), 'Eroare.')).toBe(
      'Eroare.'
    );
  });
});
