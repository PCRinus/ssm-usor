import type { WorkAccidentCase } from '@ssm-usor/contracts';
import { fiamCodeLists, fiamMaterialAgents } from '@ssm-usor/contracts/fiam-codes';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { WorkAccidentFiamResponse } from '@/api/generated/api';
import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, workplaceListItem } from '@/test/records';
import { replayedInput, replayedText } from '@/test/replay';
import {
  caseDocumentRecord,
  type CaseDocumentsRecord,
  caseRevisionRecord,
  caseSideRequest,
  noCaseDocuments,
  victimId,
  workAccidentCaseRecord,
  workAccidentFiamRecord,
  workAccidentId,
  workAccidentVictimRecord,
} from '@/test/work-accident-fixture';

import { FiamCodePicker, FiamCodesPicker } from './fiam-code-picker';

installFetchMock();

const casePath = `/clients/${clientId}/work-accidents/${workAccidentId}`;
const documentsPath = `${casePath}/documents`;
const fiamPath = `${casePath}/victims/${victimId}/fiam`;
const casePage = `/clienti/${clientId}/accidente-de-munca/${workAccidentId}`;
const now = new Date('2026-12-08T09:00:00Z');
const otherVictimId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

function Single({ onChange = vi.fn() }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <FiamCodePicker
      id="agent"
      testId="agent"
      options={fiamMaterialAgents}
      placeholder="Alege agentul material"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

function Several() {
  const [value, setValue] = useState<string[]>([]);
  return (
    <FiamCodesPicker
      id="causes"
      testId="causes"
      options={fiamCodeLists.workerCauses}
      placeholder="Alege cauzele"
      value={value}
      onChange={setValue}
    />
  );
}

const optionTexts = () => screen.getAllByTestId('agent-option').map((option) => option.textContent);

describe('the FIAM code pickers', () => {
  it('find a material agent by the start of its code', async () => {
    const user = userEvent.setup();
    render(<Single />);
    await user.click(screen.getByTestId('agent'));
    await user.type(screen.getByTestId('agent-search'), '10.05.01');

    expect(optionTexts()).toEqual([
      '10.05.01.00Mașini de răcire',
      '10.05.01.01Echipamente de producere a frigului',
      expect.stringMatching(/^10\.05\.01\.02/),
      '10.05.01.03Mașini de răcire',
    ]);
  });

  it('find a material agent by words typed without diacritics, and keep the choice', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Single onChange={onChange} />);
    await user.click(screen.getByTestId('agent'));
    await user.type(screen.getByTestId('agent-search'), 'masini racire');

    expect(optionTexts()).toContain('10.05.01.03Mașini de răcire');
    expect(optionTexts()).toContain('10.05.99.00Alte mașini de răcire');
    await user.click(screen.getByRole('option', { name: /10\.05\.01\.03/ }));

    expect(onChange).toHaveBeenCalledWith('10.05.01.03');
    expect(screen.getByTestId('agent').textContent).toBe('10.05.01.03Mașini de răcire');
  });

  it('list a page of matches and say how many more there are', async () => {
    const user = userEvent.setup();
    render(<Single />);
    await user.click(screen.getByTestId('agent'));

    expect(screen.getAllByTestId('agent-option')).toHaveLength(60);
    expect(
      screen.getByText(
        `Încă ${fiamMaterialAgents.length - 60} rezultate. Scrie mai mult ca să le restrângi.`
      )
    ).toBeTruthy();
  });

  it('keep a person’s codes and what is typed to find them out of a session replay', async () => {
    const user = userEvent.setup();
    render(<Single />);
    await user.click(screen.getByTestId('agent'));
    await user.type(screen.getByTestId('agent-search'), 'racire');
    await user.click(screen.getByRole('option', { name: /10\.05\.01\.03/ }));

    expect(replayedText(screen.getByTestId('agent'))).not.toContain('răcire');
    await user.click(screen.getByTestId('agent'));
    const search = screen.getByTestId<HTMLInputElement>('agent-search');
    await user.type(search, 'frig');
    expect(replayedInput(search)).toBe('****');
  });

  it('choose several causes and take one back', async () => {
    const user = userEvent.setup();
    render(<Several />);
    await user.click(screen.getByTestId('causes'));
    await user.type(screen.getByTestId('causes-search'), '01');
    const cause = screen.getByRole('option', { name: /Neutilizarea mijloacelor/ });
    await user.click(cause);
    expect(cause.getAttribute('aria-selected')).toBe('true');
    await user.clear(screen.getByTestId('causes-search'));
    await user.type(screen.getByTestId('causes-search'), 'oboseala');
    await user.click(screen.getAllByTestId('causes-option')[0]!);
    await user.keyboard('{Escape}');

    const chosen = screen.getByTestId('causes-chosen');
    expect(within(chosen).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByTestId('causes').textContent).toBe('2 cauze alese; adaugă alta');
    await user.click(within(chosen).getByRole('button', { name: /Scoate cauza 01/ }));
    expect(within(screen.getByTestId('causes-chosen')).getAllByRole('listitem')).toHaveLength(1);
  });
});

function twoPeople(registerSecond = false) {
  return workAccidentCaseRecord(
    {
      victims: [
        workAccidentVictimRecord(),
        workAccidentVictimRecord({
          id: otherVictimId,
          person: {
            type: 'outside',
            name: 'Ioana Pătrașcu',
            employerName: 'Imobiliara Nord S.R.L.',
          },
          displayName: 'Ioana Pătrașcu',
          registration: registerSecond
            ? { type: 'client' }
            : { type: 'other_employer', employerName: 'Imobiliara Nord S.R.L.' },
        }),
      ],
    },
    { now }
  );
}

function mockCase(
  accident: WorkAccidentCase,
  documents: CaseDocumentsRecord = noCaseDocuments(),
  fiam: WorkAccidentFiamResponse = workAccidentFiamRecord(),
  answers: Record<string, (body: unknown) => Response> = {}
) {
  mockApi((init, url) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
    const answer = answers[`${method} ${url.pathname}`];
    if (answer) return answer(body);
    if (url.pathname === fiamPath && method === 'GET') return Response.json(fiam);
    const side = caseSideRequest(url, method, documents);
    if (side) return side;
    if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
    if (url.pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: [workplaceListItem()] });
    }
    if (url.pathname === casePath && method === 'GET') return Response.json({ case: accident });
  });
}

async function openPage() {
  const user = userEvent.setup();
  mountApp(authFixture(makeSession()).client, casePage);
  await screen.findByTestId('work-accident-page');
  await waitFor(() => expect(requestsTo(documentsPath)).not.toHaveLength(0));
  return user;
}

async function openSteps(user: ReturnType<typeof userEvent.setup>, key: string) {
  const items = screen
    .getAllByTestId('work-accident-step')
    .filter((item) => item.dataset.step === key);
  for (const item of items) {
    if (!item.querySelector('[data-testid="work-accident-document"]')) {
      await user.click(within(item).getByTestId('work-accident-step-toggle'));
    }
  }
  return items;
}

const fiamLines = () =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="work-accident-document"]')].filter(
    (line) => line.dataset.type === 'work_accident_fiam'
  );

describe('the FIAM step', () => {
  it('has a line for each person the client registers and none for one registered elsewhere', async () => {
    mockCase(twoPeople());
    const user = await openPage();
    const steps = await openSteps(user, 'fiam');

    expect(steps).toHaveLength(1);
    await waitFor(() => expect(fiamLines()).toHaveLength(1));
    expect(fiamLines()[0]!.dataset.victim).toBe(victimId);
    expect(requestsTo(`${casePath}/victims/${otherVictimId}/fiam`)).toEqual([]);
  });

  it('says what the form still lacks and where to fill it in', async () => {
    mockCase(twoPeople());
    const user = await openPage();
    await openSteps(user, 'fiam');

    const gaps = await screen.findByTestId('fiam-form-gaps');
    expect(
      [...gaps.querySelectorAll('p')].map((line) => [line.dataset.source, line.textContent])
    ).toEqual([
      ['fiam_case', 'De completat în datele comune FIAM: tipul angajatorului.'],
      ['fiam', 'De completat în datele formularului: tipul leziunii.'],
      ['worker', 'De completat la datele lucrătorului: ocupația și codul COR.'],
    ]);
  });

  it('generates the form for its person', async () => {
    mockCase(twoPeople(), noCaseDocuments(), workAccidentFiamRecord(), {
      [`POST ${documentsPath}/work_accident_fiam/generate`]: () =>
        Response.json({
          document: caseDocumentRecord('work_accident_fiam', [caseRevisionRecord()], {
            victimId,
          }),
        }),
    });
    const user = await openPage();
    await openSteps(user, 'fiam');
    await waitFor(() => expect(fiamLines()).toHaveLength(1));
    await user.click(within(fiamLines()[0]!).getByTestId('work-accident-document-generate'));

    await waitFor(() =>
      expect(bodiesOf(`${documentsPath}/work_accident_fiam/generate`, 'POST')).toEqual([
        { victimId },
      ])
    );
  });

  it('shows the person’s own form, not another person’s', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [
        caseDocumentRecord('work_accident_fiam', [caseRevisionRecord()], {
          victimId: otherVictimId,
        }),
      ],
    };
    mockCase(twoPeople(true), documents);
    const user = await openPage();
    await openSteps(user, 'fiam');

    await waitFor(() =>
      expect(fiamLines().map((line) => [line.dataset.victim, line.dataset.state])).toEqual([
        [victimId, 'none'],
        [otherVictimId, 'draft'],
      ])
    );
    expect(screen.getAllByTestId('fiam-case-fill')).toHaveLength(1);
  });

  it('asks again before issuing a form that still has empty fields', async () => {
    const draft = caseRevisionRecord();
    const documents = {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('work_accident_fiam', [draft], { victimId })],
    };
    const issuePath = `${documentsPath}/6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f/revisions/${draft.id}/issue`;
    mockCase(twoPeople(), documents, workAccidentFiamRecord(), {
      [`POST ${issuePath}`]: (body) =>
        (body as { acceptUnfilled?: boolean }).acceptUnfilled
          ? Response.json({ document: documents.documents[0] })
          : Response.json(
              { error: 'conflict', message: 'Refused.', reason: 'unfilled_text' },
              { status: 409 }
            ),
    });
    const user = await openPage();
    await openSteps(user, 'fiam');
    await waitFor(() => expect(fiamLines()[0]?.dataset.state).toBe('draft'));
    await user.click(within(fiamLines()[0]!).getByTestId('work-accident-document-issue'));
    const dialog = await screen.findByTestId('work-accident-document-dialog');
    await user.click(within(dialog).getByTestId('work-accident-document-confirm'));

    expect(await within(dialog).findByText(/Unele rubrici au rămas goale/)).toBeTruthy();
    await user.click(within(dialog).getByTestId('work-accident-document-confirm'));
    await waitFor(() =>
      expect(bodiesOf(issuePath, 'POST')).toEqual([
        { acceptUnfilled: false },
        { acceptUnfilled: true },
      ])
    );
  });
});

describe('the FIAM dialog', () => {
  it('shows derived values and saves the chosen personal codes and overrides', async () => {
    mockCase(twoPeople(), noCaseDocuments(), workAccidentFiamRecord(), {
      [`PUT ${fiamPath}`]: () => Response.json(workAccidentFiamRecord()),
    });
    const user = await openPage();
    await openSteps(user, 'fiam');
    await user.click(await screen.findByTestId('fiam-form-fill'));
    const dialog = await screen.findByTestId('fiam-dialog');

    expect(within(dialog).queryByTestId('fiam-employerType')).toBeNull();
    expect(within(dialog).getByTestId('fiam-citizenship-derived')).toHaveProperty('readOnly', true);
    expect(within(dialog).getByTestId('fiam-shifts-derived')).toHaveProperty('value', '1');
    expect(within(dialog).getByTestId('fiam-workplaceStartedOn-derived')).toHaveProperty(
      'value',
      '15.03.2023'
    );
    await user.type(within(dialog).getByTestId('fiam-shifts'), '2');
    await user.selectOptions(within(dialog).getByTestId('fiam-shiftLength'), '12_ore');
    await user.click(within(dialog).getByTestId('fiam-injuryType'));
    await user.type(screen.getByTestId('fiam-injuryType-search'), 'fracturi inchise');
    await user.click(screen.getByRole('option', { name: /021/ }));
    await user.click(within(dialog).getByTestId('fiam-contactAgent'));
    await user.type(screen.getByTestId('fiam-contactAgent-search'), 'masini racire');
    await user.click(screen.getByRole('option', { name: /10\.05\.01\.03/ }));
    const replayed = replayedText(dialog);
    expect(replayed).toContain('Datele FIAM');
    expect(replayed).not.toMatch(/handicap|Mihăilescu|Fracturi|răcire|021/);
    await user.click(within(dialog).getByTestId('fiam-save'));

    await waitFor(() =>
      expect(bodiesOf(fiamPath, 'PUT')).toEqual([
        {
          expectedUpdatedAt: workAccidentFiamRecord().updatedAt,
          answers: {
            injuryType: '021',
            contactAgent: '10.05.01.03',
            shifts: 2,
            shiftLength: '12_ore',
          },
        },
      ])
    );
    await waitFor(() => expect(screen.queryByTestId('fiam-dialog')).toBeNull());
  });

  it('asks the specialist to reopen the dialog after a version conflict', async () => {
    mockCase(twoPeople(), noCaseDocuments(), workAccidentFiamRecord(), {
      [`PUT ${fiamPath}`]: () =>
        Response.json(
          { error: 'conflict', message: 'Refused.', reason: 'work_accident_changed' },
          { status: 409 }
        ),
    });
    const user = await openPage();
    await openSteps(user, 'fiam');
    await user.click(await screen.findByTestId('fiam-form-fill'));
    const dialog = await screen.findByTestId('fiam-dialog');
    await user.click(within(dialog).getByTestId('fiam-save'));
    expect((await within(dialog).findByTestId('fiam-error')).textContent).toContain(
      'Închide fereastra și deschide-o din nou'
    );
  });

  it('asks for the ITM report on the ITM route and the invalidity once it is known', async () => {
    mockCase(
      twoPeople(),
      noCaseDocuments(),
      workAccidentFiamRecord({ route: 'itm', incapacityOutcome: 'invalidity' })
    );
    const user = await openPage();
    await openSteps(user, 'fiam');
    await user.click(await screen.findByTestId('fiam-case-fill'));
    const shared = await screen.findByTestId('fiam-case-dialog');
    expect(within(shared).getByTestId('fiam-itmReportNumber')).toBeTruthy();
    expect(within(shared).getByTestId('fiam-legalForm-derived')).toHaveProperty(
      'value',
      'Societate cu Răspundere Limitată'
    );
    expect(within(shared).getByTestId('fiam-ownership')).toBeTruthy();
    await user.click(within(shared).getByRole('button', { name: 'Renunță' }));

    await user.click(await screen.findByTestId('fiam-form-fill'));
    const dialog = await screen.findByTestId('fiam-dialog');
    expect(within(dialog).getByTestId('fiam-invalidityGrade')).toBeTruthy();
  });
});

describe('data completed after a draft was generated', () => {
  it('says to generate the draft again so it takes the new data', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('work_accident_fiam', [caseRevisionRecord()], { victimId })],
    };
    mockCase(twoPeople(), documents, workAccidentFiamRecord(), {
      [`PUT ${fiamPath}`]: () => Response.json(workAccidentFiamRecord()),
    });
    const user = await openPage();
    await openSteps(user, 'fiam');
    await waitFor(() => expect(fiamLines()[0]?.dataset.state).toBe('draft'));
    await user.click(screen.getByTestId('fiam-form-fill'));
    const dialog = await screen.findByTestId('fiam-dialog');
    await user.click(within(dialog).getByTestId('fiam-save'));

    expect(
      await screen.findByText(
        'Datele FIAM au fost salvate. Generează din nou ciorna ca să le cuprindă.'
      )
    ).toBeTruthy();
  });
});

describe('the FIAM annex step', () => {
  it('has the person’s annex line and asks only for what the annex lacks', async () => {
    mockCase(twoPeople(), noCaseDocuments(), workAccidentFiamRecord(), {
      [`PUT ${fiamPath}`]: () => Response.json(workAccidentFiamRecord()),
    });
    const user = await openPage();
    const steps = await openSteps(user, 'fiam_annex');

    expect(steps).toHaveLength(1);
    const line = await within(steps[0]!).findByTestId('work-accident-document');
    expect([line.dataset.type, line.dataset.victim]).toEqual([
      'work_accident_fiam_annex',
      victimId,
    ]);
    expect((await screen.findByTestId('fiam-annex-gaps')).textContent).toBe(
      'De completat în datele formularului: numărul FIAM dat de ITM.'
    );
    await user.click(screen.getByTestId('fiam-annex-fill'));
    const dialog = await screen.findByTestId('fiam-annex-dialog');
    expect(within(dialog).queryByTestId('fiam-invalidityGrade')).toBeNull();
    await user.type(within(dialog).getByTestId('fiam-fiamNumber'), '127/2026');
    await user.type(within(dialog).getByTestId('fiam-hospitalDays'), '4');
    await user.click(within(dialog).getByTestId('fiam-save'));

    await waitFor(() =>
      expect(bodiesOf(fiamPath, 'PUT')).toEqual([
        {
          expectedUpdatedAt: workAccidentFiamRecord().updatedAt,
          answers: { fiamNumber: '127/2026', hospitalDays: 4 },
        },
      ])
    );
  });
});
