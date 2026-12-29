import type { WorkAccidentRoute } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { WorkAccidentStatementsResponse } from '@/api/generated/api';
import { bodyOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { mountWithRouter, statementRecord } from '@/test/statement-fixture';

import { StatementsStepBody } from './statements-step';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const caseId = 'c3c3c3c3-0000-4000-8000-000000000001';
const base = `/clients/${clientId}/work-accidents/${caseId}/statements`;
const ids = {
  andrei: 'e1e1e1e1-0000-4000-8000-000000000001',
  ioana: 'e1e1e1e1-0000-4000-8000-000000000002',
  florin: 'e1e1e1e1-0000-4000-8000-000000000003',
  cosmin: 'e1e1e1e1-0000-4000-8000-000000000004',
};
const victimId = 'f1f1f1f1-0000-4000-8000-000000000001';
const statementIds = {
  andrei: 'd4d4d4d4-0000-4000-8000-000000000001',
  ioana: 'd4d4d4d4-0000-4000-8000-000000000002',
  cosmin: 'd4d4d4d4-0000-4000-8000-000000000003',
  florin: 'd4d4d4d4-0000-4000-8000-000000000004',
};

const detail = statementRecord;

const list = (overrides: Partial<WorkAccidentStatementsResponse> = {}) =>
  ({
    statements: [
      detail({
        id: statementIds.andrei,
        role: 'victim',
        state: 'in_dossier',
        declarantName: 'Andrei Mihăilescu',
        employeeId: ids.andrei,
        declarantJobTitle: 'șofer',
        victimId,
        signedAt: '2026-11-17T08:00:00Z',
        filedAt: '2026-11-18T07:15:00Z',
        filedByName: 'Daniela Popescu',
        files: ['signed', 'typed_copy'],
      }),
      detail({ state: 'signed', signedAt: '2026-11-17T16:42:00Z', files: ['signed'] }),
      detail({
        id: statementIds.cosmin,
        declarantName: 'Cosmin Vlad',
        employeeId: ids.cosmin,
        declarantJobTitle: 'manipulant mărfuri',
        notifiedAt: '2026-11-17T09:00:00Z',
        notifiedChannel: 'sms',
        notifiedAddressHint: '0744 ••• 318',
      }),
      detail({
        id: statementIds.florin,
        state: 'on_paper',
        declarantName: 'Florin Stan',
        employeeId: ids.florin,
        declarantJobTitle: 'șef de tură',
        paperReceivedAt: '2026-11-18T10:00:00Z',
        pageCount: 2,
        files: ['paper_original'],
      }),
    ],
    candidates: [
      {
        employeeId: ids.andrei,
        name: 'Andrei Mihăilescu',
        jobTitle: 'șofer',
        workplace: 'Depozit Cluj',
        victimId,
        reach: 'participant',
        agreement: null,
      },
      {
        employeeId: ids.ioana,
        name: 'Ioana Pătrașcu',
        jobTitle: 'gestionar',
        workplace: 'Depozit Cluj',
        victimId: null,
        reach: 'participant',
        agreement: null,
      },
      {
        employeeId: ids.cosmin,
        name: 'Cosmin Vlad',
        jobTitle: 'manipulant mărfuri',
        workplace: 'Depozit Cluj',
        victimId: null,
        reach: 'participant',
        agreement: null,
      },
      {
        employeeId: ids.florin,
        name: 'Florin Stan',
        jobTitle: 'șef de tură',
        workplace: 'Depozit Cluj',
        victimId: null,
        reach: 'invitable',
        agreement: 'none',
      },
    ],
    ...overrides,
  }) satisfies WorkAccidentStatementsResponse;

function mount(props: { route?: WorkAccidentRoute; current?: boolean; readOnly?: boolean } = {}) {
  mountWithRouter(
    <StatementsStepBody
      clientId={clientId}
      caseId={caseId}
      route={props.route ?? 'commission'}
      current={props.current}
      readOnly={props.readOnly}
      actions={(holdsMain) => (
        <span data-testid="step-actions" data-holds-main={String(holdsMain)} />
      )}
    />
  );
}

installFetchMock();

const rowOf = (name: string) =>
  screen.getAllByTestId('statement-row').find((row) => row.textContent?.includes(name))!;

describe('the statements step', () => {
  it('shows each person with their state, and the action that state allows', async () => {
    mockApi((_init, url) => (url.pathname === base ? Response.json(list()) : undefined));
    mount();
    await screen.findByTestId('statements-list');
    expect(screen.getAllByTestId('statement-row').map((row) => row.dataset.state)).toEqual([
      'in_dossier',
      'signed',
      'requested',
      'on_paper',
    ]);
    expect(rowOf('Andrei').textContent).toContain('În dosar');
    expect(within(rowOf('Andrei')).getByTestId('statement-download')).toBeTruthy();
    expect(within(rowOf('Ioana')).getByTestId('statement-file')).toBeTruthy();
    expect(rowOf('Cosmin').textContent).toContain('SMS la 0744 ••• 318');
    expect(within(rowOf('Cosmin')).getByTestId('statement-resend')).toBeTruthy();
    expect(rowOf('Florin').textContent).toContain('2 pagini');
  });

  it('files a paper statement once its original is in, and asks for the original before', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              statements: [
                detail({ state: 'on_paper', pageCount: 1, files: [] }),
                detail({
                  id: statementIds.florin,
                  state: 'on_paper',
                  declarantName: 'Florin Stan',
                  employeeId: ids.florin,
                  pageCount: 2,
                  paperReceivedAt: '2026-11-18T10:00:00Z',
                  files: ['paper_original'],
                }),
              ],
            })
          )
        : undefined
    );
    mount();
    await screen.findByTestId('statements-list');
    expect(within(rowOf('Ioana')).queryByTestId('statement-file')).toBeNull();
    expect(within(rowOf('Ioana')).getByTestId('statement-original')).toBeTruthy();
    await user.click(within(rowOf('Florin')).getByTestId('statement-file'));
    const filing = await screen.findByTestId('file-statement-dialog');
    expect(within(filing).getByText(/certifici că este conformă cu originalul/)).toBeTruthy();
    expect(within(filing).getByRole('button', { name: 'Vezi originalul' })).toBeTruthy();
  });

  it('sends the scan to the statement it just recorded, not to an art. 134 declaration', async () => {
    const user = userEvent.setup();
    const declaration = detail({
      id: 'd4d4d4d4-0000-4000-8000-000000000009',
      role: 'medical_declaration',
      state: 'voided',
      declarantName: 'Andrei Mihăilescu',
      employeeId: ids.andrei,
      voidedAt: '2026-11-16T09:00:00Z',
    });
    const recorded = detail({
      id: statementIds.florin,
      state: 'on_paper',
      declarantName: 'Florin Stan',
      employeeId: ids.florin,
      paperReceivedAt: '2026-11-18T10:00:00Z',
      pageCount: 1,
    });
    mockApi((_init, url) => {
      if (url.pathname === base) return Response.json(list({ statements: [declaration] }));
      if (url.pathname === `${base}/paper`) {
        return Response.json(list({ statements: [declaration, recorded] }));
      }
      if (url.pathname.endsWith('/paper-original')) {
        return Response.json(
          list({ statements: [declaration, { ...recorded, files: ['paper_original'] }] })
        );
      }
      return undefined;
    });
    mount();
    await user.click(await screen.findByTestId('statements-paper'));
    const dialog = await screen.findByTestId('paper-statement-dialog');
    await user.selectOptions(within(dialog).getByTestId('paper-statement-who'), `e:${ids.florin}`);
    await user.type(within(dialog).getByTestId('paper-statement-text'), 'Am văzut căderea.');
    expect(within(dialog).getByTestId<HTMLInputElement>('paper-statement-file').required).toBe(
      false
    );
    await user.upload(
      within(dialog).getByTestId('paper-statement-file'),
      new File(['%PDF-1.7'], 'declaratie.pdf', { type: 'application/pdf' })
    );
    await user.click(within(dialog).getByTestId('paper-statement-save'));

    await waitFor(() =>
      expect(requestsTo(`${base}/${statementIds.florin}/paper-original`, 'PUT')).toHaveLength(1)
    );
    expect(requestsTo(`${base}/${declaration.id}/paper-original`, 'PUT')).toHaveLength(0);
  });

  it('gives a paper statement the role of the person it is from', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) =>
      url.pathname === base ? Response.json(list({ statements: [] })) : undefined
    );
    mount();
    await user.click(await screen.findByTestId('statements-paper'));
    const dialog = await screen.findByTestId('paper-statement-dialog');
    const who = within(dialog).getByTestId<HTMLSelectElement>('paper-statement-who');
    const role = () => within(dialog).getByLabelText<HTMLSelectElement>(/Rolul.*obligatoriu/).value;
    expect(who.value).toBe(`e:${ids.andrei}`);
    expect(role()).toBe('victim');
    await user.selectOptions(who, `e:${ids.ioana}`);
    expect(role()).toBe('witness');
    await user.selectOptions(who, `e:${ids.andrei}`);
    expect(role()).toBe('victim');
  });

  it('offers the paper path for a worker who withdrew the agreement', async () => {
    const user = userEvent.setup();
    const existing = list();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              candidates: existing.candidates.map((candidate) =>
                candidate.employeeId === ids.florin
                  ? { ...candidate, reach: 'withdrawn' as const, agreement: 'withdrawn' as const }
                  : candidate
              ),
            })
          )
        : undefined
    );
    mount();
    await user.click(await screen.findByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    const worker = within(dialog)
      .getByText('A retras acordul. Declarația se ia pe hârtie.')
      .closest('li')!;
    expect(within(worker).getByRole<HTMLButtonElement>('checkbox').disabled).toBe(true);
    await user.click(within(worker).getByRole('button', { name: 'Declarație pe hârtie' }));
    expect((await screen.findByTestId<HTMLSelectElement>('paper-statement-who')).value).toBe(
      `e:${ids.florin}`
    );
  });

  it('tells why a worker cannot sign yet, and whom it waits for', async () => {
    const user = userEvent.setup();
    const existing = list();
    const standing = {
      [ids.andrei]: 'old_text',
      [ids.ioana]: 'awaiting_employer',
      [ids.florin]: 'none',
    } as const;
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              statements: existing.statements.map((statement) =>
                statement.id === statementIds.cosmin
                  ? { ...statement, agreement: 'awaiting_employer' as const }
                  : statement
              ),
              candidates: existing.candidates.map((candidate) => ({
                ...candidate,
                agreement: standing[candidate.employeeId as keyof typeof standing] ?? null,
              })),
            })
          )
        : undefined
    );
    mount();
    await screen.findByTestId('statements-list');
    expect(within(rowOf('Cosmin')).getByTestId('statement-agreement').textContent).toBe(
      'Actul adițional așteaptă semnătura administratorului clientului în portal.'
    );
    expect(within(rowOf('Andrei')).queryByTestId('statement-agreement')).toBeNull();

    await user.click(screen.getByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    const lineOf = (name: string) =>
      within(
        within(dialog)
          .getAllByTestId('request-statements-candidate')
          .find((row) => row.textContent?.includes(name))!
      ).getByTestId('request-statements-agreement').textContent;
    expect(lineOf('Andrei Mihăilescu')).toContain('Act adițional vechi');
    expect(lineOf('Ioana Pătrașcu')).toContain('administratorului clientului');
    expect(lineOf('Florin Stan')).toContain('Fără act adițional');
  });

  it('tells an invited worker who has not signed in from one the request will invite', async () => {
    const user = userEvent.setup();
    const existing = list();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              candidates: existing.candidates.map((candidate) =>
                candidate.employeeId === ids.ioana
                  ? { ...candidate, reach: 'invited' as const }
                  : candidate
              ),
            })
          )
        : undefined
    );
    mount();
    await user.click(await screen.findByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    const lineOf = (name: string) =>
      within(
        within(dialog)
          .getAllByTestId('request-statements-candidate')
          .find((row) => row.textContent?.includes(name))!
      ).queryByTestId('request-statements-portal')?.textContent;
    expect(lineOf('Ioana Pătrașcu')).toBe('A primit invitația în portal; nu s-a conectat încă.');
    expect(lineOf('Florin Stan')).toBe('Nu e încă în portal: primește invitația.');
    expect(lineOf('Andrei Mihăilescu')).toBeUndefined();
  });

  it('names the injured person’s role „Persoana accidentată”', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) => (url.pathname === base ? Response.json(list()) : undefined));
    mount();
    await screen.findByTestId('statements-list');
    expect(rowOf('Andrei').textContent).toContain('Persoana accidentată');
    await user.click(screen.getByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    await user.click(within(dialog).getByLabelText(/Andrei Mihăilescu/));
    expect(within(dialog).getByRole('option', { name: 'Persoana accidentată' })).toBeTruthy();
    expect(within(dialog).queryByRole('option', { name: 'Victimă' })).toBeNull();
  });

  it('draws one action dark on the current step: the first to file, else the request', async () => {
    mockApi((_init, url) => (url.pathname === base ? Response.json(list()) : undefined));
    mount({ current: true });
    await screen.findByTestId('statements-list');
    const filing = screen.getAllByTestId('statement-file');
    expect(filing.map((button) => button.dataset.variant)).toEqual(['default', 'secondary']);
    expect(screen.getByTestId('statements-request').dataset.variant).toBe('secondary');
    expect(screen.getByTestId('step-actions').dataset.holdsMain).toBe('true');
  });

  it('leaves the dark action to the step when nothing awaits the member', async () => {
    const baseList = list();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json({
            ...baseList,
            statements: baseList.statements.map((statement) => ({ ...statement, canFile: false })),
          })
        : undefined
    );
    mount({ current: true });
    await screen.findByTestId('statements-list');
    expect(screen.getByTestId('step-actions').dataset.holdsMain).toBe('false');
  });

  it('offers „Pune în dosar” and the ID photo only when the user can file that statement', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              statements: [
                detail({
                  state: 'signed',
                  signedAt: '2026-11-17T16:42:00Z',
                  canFile: true,
                  files: ['signed', 'id_photo'],
                }),
                detail({
                  id: statementIds.cosmin,
                  declarantName: 'Cosmin Vlad',
                  employeeId: ids.cosmin,
                  state: 'signed',
                  signedAt: '2026-11-17T16:50:00Z',
                  canFile: false,
                  files: ['signed'],
                }),
              ],
            })
          )
        : undefined
    );
    mount({ route: 'minor' });
    await screen.findByTestId('statements-list');
    expect(within(rowOf('Ioana')).getByTestId('statement-file')).toBeTruthy();
    expect(within(rowOf('Cosmin')).queryByTestId('statement-file')).toBeNull();
    expect(within(rowOf('Cosmin')).getByTestId('statement-requester-files').textContent).toBe(
      'Doar specialistul care a cerut declarația o poate pune în dosar.'
    );
    expect(within(rowOf('Ioana')).queryByTestId('statement-requester-files')).toBeNull();

    await user.click(within(rowOf('Ioana')).getByTestId('statement-more'));
    expect(await screen.findByTestId('statement-download-id_photo')).toBeTruthy();
    await user.keyboard('{Escape}');

    await user.click(within(rowOf('Ioana')).getByTestId('statement-file'));
    const dialog = await screen.findByTestId('file-statement-dialog');
    expect(dialog.textContent).toContain('Persoana care a luat declarația');
    expect(dialog.textContent).not.toContain('Membru comisie');
    await user.keyboard('{Escape}');

    await user.click(screen.getByTestId('statements-paper'));
    const paperDialog = await screen.findByTestId('paper-statement-dialog');
    expect(paperDialog.textContent).toContain('persoana care a luat declarația');
    expect(paperDialog.textContent).not.toContain('membru al comisiei');
  });

  it('blocks filing and prompts void + request again when a signed statement is on the outdated form', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              statements: [
                detail({
                  state: 'signed',
                  signedAt: '2026-11-17T16:42:00Z',
                  canFile: true,
                  formOutdated: true,
                  files: ['signed'],
                }),
              ],
            })
          )
        : undefined
    );
    mount({ route: 'commission' });
    await screen.findByTestId('statements-list');
    const row = within(rowOf('Ioana'));
    expect(row.queryByTestId('statement-file')).toBeNull();
    expect(row.getByTestId('statement-form-outdated').textContent).toContain(
      'Semnată pe formularul de accident ușor'
    );
    await user.click(row.getByTestId('statement-void-outdated'));
    expect(await screen.findByTestId('void-statement-dialog')).toBeTruthy();
  });

  it('asks only workers without an open request, with the role each gives', async () => {
    const user = userEvent.setup();
    mockApi((init, url) => {
      if (url.pathname !== base) return undefined;
      if (init?.method === 'POST')
        return Response.json({ ...list(), unreached: [] }, { status: 201 });
      return Response.json(list());
    });
    mount();
    await user.click(await screen.findByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    const offered = within(dialog)
      .getAllByTestId('request-statements-candidate')
      .map((row) => row.textContent);
    expect(offered.some((text) => text?.includes('Cosmin Vlad'))).toBe(false);
    expect(within(dialog).getByText('Florin Stan').hasAttribute('data-replay-mask')).toBe(true);
    await user.click(within(dialog).getByLabelText(/Andrei Mihăilescu/));
    await user.click(within(dialog).getByLabelText(/Florin Stan/));
    await user.click(within(dialog).getByTestId('request-statements-send'));
    await waitFor(() => expect(requestsTo(base, 'POST')).toHaveLength(1));
    expect(bodyOf(base, 'POST')).toEqual({
      requests: [
        { employeeId: ids.andrei, role: 'victim', victimId },
        { employeeId: ids.florin, role: 'witness', victimId: null },
      ],
    });
  });

  it('explains the trial refusal only for the worker whose SMS was refused', async () => {
    const user = userEvent.setup();
    mockApi((init, url) => {
      if (url.pathname !== base) return undefined;
      return init?.method === 'POST'
        ? Response.json(
            {
              ...list(),
              unreached: [statementIds.andrei, statementIds.florin],
              smsTrialRefused: [statementIds.andrei],
            },
            { status: 201 }
          )
        : Response.json(list());
    });
    mount();
    await user.click(await screen.findByTestId('statements-request'));
    const dialog = await screen.findByTestId('request-statements-dialog');
    await user.click(within(dialog).getByLabelText(/Andrei Mihăilescu/));
    await user.click(within(dialog).getByLabelText(/Florin Stan/));
    await user.click(within(dialog).getByTestId('request-statements-send'));
    const warnings = await screen.findAllByTestId('request-statements-unreached');
    expect(warnings.map((notice) => notice.textContent)).toEqual([
      expect.stringMatching(/^Florin Stan: /),
      'Andrei Mihăilescu: În perioada de probă codurile nu se trimit prin SMS: declarația se ia pe hârtie.',
    ]);
  });

  it('puts a signed statement in the dossier with the member’s own code', async () => {
    const user = userEvent.setup();
    const sessionId = '5e5e5e5e-0000-4000-8000-000000000001';
    mockApi((init, url) => {
      if (url.pathname === base) return Response.json(list());
      if (url.pathname === '/me/signing-sessions' && init?.method === 'POST')
        return Response.json({
          sessionId,
          channel: 'email',
          addressHint: 'd***@example.test',
          expiresAt: '2026-11-18T08:10:00Z',
          items: [],
        });
      if (url.pathname === `/me/signing-sessions/${sessionId}/sign`)
        return Response.json({
          signed: [],
          failed: [],
          agreements: [],
          statements: [{ statementId: statementIds.ioana, signed: true, reason: null }],
        });
    });
    mount();
    await screen.findByTestId('statements-list');
    await user.click(within(rowOf('Ioana')).getByTestId('statement-file'));
    await user.click(await screen.findByTestId('file-statement-send'));
    expect(bodyOf('/me/signing-sessions', 'POST')).toEqual({
      requestIds: [],
      statementIds: [statementIds.ioana],
    });
    await user.type(await screen.findByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-submit'));
    await waitFor(() => expect(screen.queryByTestId('file-statement-dialog')).toBeNull());
    expect(bodyOf(`/me/signing-sessions/${sessionId}/sign`, 'POST')).toEqual({ code: '123456' });
  });

  it('shows a lone extra action as a button beside the main one, not in a menu', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) => (url.pathname === base ? Response.json(list()) : undefined));
    mount();
    await screen.findByTestId('statements-list');
    const requested = within(rowOf('Cosmin'));
    expect(requested.getByTestId('statement-resend')).toBeTruthy();
    expect(requested.queryByTestId('statement-more')).toBeNull();
    await user.click(requested.getByTestId('statement-void'));
    expect(await screen.findByTestId('void-statement-reason')).toBeTruthy();
  });

  it('keeps out of the menu the file the row already downloads', async () => {
    mockApi((_init, url) => (url.pathname === base ? Response.json(list()) : undefined));
    mount({ readOnly: true });
    await screen.findByTestId('statements-list');
    const paper = within(rowOf('Florin'));
    expect(paper.getByTestId('statement-download')).toBeTruthy();
    expect(paper.queryByTestId('statement-more')).toBeNull();
    expect(paper.getAllByRole('button')).toHaveLength(1);

    const filed = within(rowOf('Andrei'));
    expect(filed.queryByTestId('statement-more')).toBeNull();
    expect(filed.queryByTestId('statement-download-typed_copy')).toBeNull();
    expect(filed.getByTestId('statement-download-signed').textContent).toBe('Declarația semnată');
  });

  it('voids a statement already in the dossier and asks the same person again', async () => {
    const user = userEvent.setup();
    const voidPath = `${base}/${statementIds.andrei}/void`;
    mockApi((_init, url) => {
      if (url.pathname === base || url.pathname === voidPath) return Response.json(list());
    });
    mount();
    await screen.findByTestId('statements-list');
    await user.click(within(rowOf('Andrei')).getByTestId('statement-more'));
    await user.click(await screen.findByRole('menuitem', { name: 'Anulează declarația' }));
    await user.type(
      await screen.findByTestId('void-statement-reason'),
      'A scris despre alt eveniment.'
    );
    await user.click(screen.getByTestId('void-statement-confirm'));
    await waitFor(() => expect(requestsTo(voidPath, 'POST')).toHaveLength(1));
    expect(bodyOf(voidPath, 'POST')).toEqual({
      reason: 'A scris despre alt eveniment.',
      requestAgain: true,
    });
  });

  it('leaves the worker’s art. 134 declaration to its own step', async () => {
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list({
              statements: [
                detail({ state: 'signed', files: ['signed'] }),
                detail({
                  id: statementIds.andrei,
                  role: 'medical_declaration',
                  declarantName: 'Andrei Mihăilescu',
                  employeeId: ids.andrei,
                }),
              ],
            })
          )
        : undefined
    );
    mount();
    await screen.findByTestId('statements-list');
    expect(screen.getAllByTestId('statement-row')).toHaveLength(1);
    expect(screen.queryByText('Andrei Mihăilescu')).toBeNull();
  });
});
