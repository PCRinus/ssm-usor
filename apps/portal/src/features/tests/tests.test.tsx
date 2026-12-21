import '@/test/api-mock';

import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventType, IncrementalSource, MouseInteractions, record } from 'posthog-js/rrweb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  answerPortalTestAttempt,
  finishPortalTestAttempt,
  getPortalMaterialLink,
  getPortalTestSheet,
  getPortalTestSheetLink,
  type PortalTestsResponse,
  startPortalTestAttempt,
  type TestAttemptOutcome,
  type TestAttemptResponseAttempt,
  useGetPortalTests,
  useGetPortalTestStudyCard,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { portalReplay } from '@/app/observability/posthog';
import { openOutdatedDialog, resetReloadStore } from '@/features/reload/reload-store';
import { resetAttemptSaveControllers } from '@/features/tests/attempt';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockQuery,
  mountPortal,
  participation,
  portalTests,
  stubEmployeePortal,
  testStatus,
} from '@/test/portal';

const { participantId } = participation();
const signedIn = () => fakeAuthClient(fakeSession());

type Attempt = TestAttemptResponseAttempt;

function attempt(id: string, answered = 0, prefix = 'Întrebarea'): Attempt {
  return {
    id,
    domain: 'ssm',
    test: 'hiring',
    startedAt: '2026-10-21T08:00:00Z',
    total: 10,
    questions: Array.from({ length: 10 }, (_, index) => ({
      questionId: `6f0c3e43-0c1b-4f4b-8a1e-00000000q${String(index).padStart(3, '0')}`,
      text: `${prefix} ${index + 1}: ce faci la locul de muncă?`,
      options: [{ text: 'Varianta A' }, { text: 'Varianta B' }, { text: 'Varianta C' }],
      chosen: index < answered ? [0] : [],
    })),
  };
}

const firstAttempt = attempt('6f0c3e43-0c1b-4f4b-8a1e-0000000a0001');

const outcome = (overrides: Partial<TestAttemptOutcome> = {}): TestAttemptOutcome => ({
  id: firstAttempt.id,
  domain: 'ssm',
  test: 'hiring',
  finishedAt: '2026-10-21T08:10:00Z',
  score: 7,
  total: 10,
  passed: true,
  mistakes: [],
  ...overrides,
});

const awaitingSsm = () =>
  portalTests({ ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) } });

const studyCard = {
  explanations: [
    'Legea 319/2006 este legea securității și sănătății în muncă.',
    'Echipamentul de protecție primit se poartă întotdeauna.',
  ],
  material: {
    revisionId: '6f0c3e43-0c1b-4f4b-8a1e-0000000d0001',
    title: 'Materialul de instruire introductiv-generală',
    issuedAt: '2026-10-01T09:00:00Z',
  },
};

beforeEach(() => {
  stubEmployeePortal();
  mockQuery(useGetPortalTests, awaitingSsm());
  mockQuery(useGetPortalTestStudyCard, studyCard);
  vi.mocked(startPortalTestAttempt).mockResolvedValue({ attempt: firstAttempt });
  vi.mocked(answerPortalTestAttempt).mockImplementation(
    async (_participant, attemptId, questionIndex, { chosen }) => {
      const answered = attempt(attemptId);
      answered.questions[Number(questionIndex)]!.chosen = chosen;
      return { attempt: answered };
    }
  );
  vi.mocked(finishPortalTestAttempt).mockResolvedValue(outcome());
  vi.mocked(getPortalTestSheetLink).mockResolvedValue({
    url: 'https://files.example.test/signed/test-sheet',
    fileName: 'Fisa-de-test-TASSM-Pop-Ana-2026-10-21.pdf',
    expiresInSeconds: 600,
  });
  vi.mocked(getPortalMaterialLink).mockResolvedValue({
    url: 'https://files.example.test/signed/material',
    fileName: 'Material de instruire introductiv-generală.pdf',
    expiresInSeconds: 600,
  });
});

afterEach(() => {
  resetAttemptSaveControllers();
  act(() => resetReloadStore());
  disposeRuntimes();
});

async function openSitting(path = '/instruiri/test/ssm/hiring') {
  const user = userEvent.setup();
  mountPortal(signedIn(), path);
  await user.click(await screen.findByTestId('test-start'));
  await screen.findByTestId('test-sitting');
  return user;
}

const option = (text: string) => screen.getByRole('checkbox', { name: text });

describe('Acasă', () => {
  it('lists each awaiting test beside the signatures, leading to its page', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) },
        su: {
          status: testStatus({
            state: 'annual_due',
            awaitingTest: 'annual',
            lastPassedOn: '2025-10-01',
            dueOn: '2026-10-01',
          }),
        },
      })
    );
    mountPortal(signedIn());

    const items = within(await screen.findByTestId('home-tests')).getAllByTestId('home-test-item');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Testul la angajare SSM te așteaptă'),
      expect.stringContaining('Testul anual SU este scadent'),
    ]);
    expect(items.map((item) => item.getAttribute('href'))).toEqual([
      '/instruiri/test/ssm/hiring',
      '/instruiri/test/su/annual',
    ]);
    expect(screen.getByTestId('home-todo')).toBeTruthy();
  });

  it('says a started test continues where it stopped', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: {
          status: testStatus({ state: 'pending', awaitingTest: 'hiring' }),
          inProgress: attempt(firstAttempt.id, 3),
        },
      })
    );
    mountPortal(signedIn());
    expect((await screen.findByTestId('home-test-item')).textContent).toContain(
      'continui de unde ai rămas'
    );
  });

  it('shows nothing about tests while none awaits', async () => {
    mockQuery(useGetPortalTests, portalTests());
    mountPortal(signedIn());
    await screen.findByTestId('home-todo');
    expect(screen.queryByTestId('home-tests')).toBeNull();
  });
});

describe('Instruiri', () => {
  it('shows per domain the test state and the results with day and grade, and links an awaiting test', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) },
        su: {
          status: testStatus({
            state: 'passed',
            lastPassedOn: '2026-02-03',
            dueOn: '2027-02-03',
          }),
          results: [
            {
              id: '6f0c3e43-0c1b-4f4b-8a1e-0000000e0001',
              employeeId: participation().employeeId!,
              domain: 'su',
              test: 'hiring',
              takenOn: '2026-02-03',
              material: 'Test de verificare a cunoștințelor la angajare (TASU)',
              grade: 'admis',
              examiner: { name: 'Ioana Dinu', jobTitle: 'Cadru tehnic PSI' },
              source: 'portal',
              attemptId: '6f0c3e43-0c1b-4f4b-8a1e-0000000a0009',
              sheet: { available: true, signed: { trainee: 'signed', examiner: 'pending' } },
              createdAt: '2026-02-03T10:00:00Z',
              updatedAt: '2026-02-03T10:00:00Z',
            },
          ],
        },
      })
    );
    mountPortal(signedIn(), '/instruiri');

    const ssm = await screen.findByTestId('training-tests-ssm');
    expect(within(ssm).getByTestId('training-test-state-ssm').textContent).toBe('De susținut');
    expect(within(ssm).getByTestId('training-test-open-ssm').textContent).toBe('Susține testul');
    expect(within(ssm).getByTestId('training-test-open-ssm').getAttribute('href')).toBe(
      '/instruiri/test/ssm/hiring'
    );

    const su = screen.getByTestId('training-tests-su');
    expect(within(su).getByTestId('training-test-state-su').textContent).toBe('Promovat');
    const result = within(su).getByTestId('training-test-result');
    expect(result.textContent).toContain('Testul la angajare SU');
    expect(result.textContent).toContain('Admis, 3 feb. 2026');
    expect(within(su).getByTestId('training-test-due-su').textContent).toBe(
      'Următorul test anual: 3 feb. 2027'
    );
    expect(within(su).queryByTestId('training-test-open-su')).toBeNull();
    expect(within(result).getByTestId('training-test-sheet-slots').textContent).toBe(
      'Semnătura ta: semnată. Examinatorul: de semnat.'
    );
    expect(within(result).queryByTestId('training-test-sheet-sign-hint')).toBeNull();
  });

  it('shows no state and nothing to take for a hiring test from paper that could not be verified', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({ ssm: { status: testStatus({ state: 'unverified' }) } })
    );
    mountPortal(signedIn(), '/instruiri');

    const ssm = await screen.findByTestId('training-tests-ssm');
    expect(within(ssm).queryByTestId('training-test-state-ssm')).toBeNull();
    expect(within(ssm).queryByTestId('training-test-open-ssm')).toBeNull();
    expect(ssm.textContent).not.toContain('Testul la angajare apare');
  });

  it('offers to continue a test in progress', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: {
          status: testStatus({ state: 'pending', awaitingTest: 'hiring' }),
          inProgress: attempt(firstAttempt.id, 2),
        },
      })
    );
    mountPortal(signedIn(), '/instruiri');
    expect((await screen.findByTestId('training-test-open-ssm')).textContent).toBe(
      'Continuă testul'
    );
  });
});

describe('the test sheet in Instruiri', () => {
  type ResultRow = PortalTestsResponse['ssm']['results'][number];
  const result = (overrides: Partial<ResultRow> = {}): ResultRow => ({
    id: '6f0c3e43-0c1b-4f4b-8a1e-0000000e0002',
    employeeId: participation().employeeId!,
    domain: 'ssm',
    test: 'hiring',
    takenOn: '2026-10-21',
    material: 'Test de verificare a cunoștințelor la angajare (TASSM)',
    grade: 'admis',
    examiner: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
    source: 'portal',
    attemptId: firstAttempt.id,
    sheet: { available: true, signed: { trainee: 'pending', examiner: 'pending' } },
    createdAt: '2026-10-21T08:10:00Z',
    updatedAt: '2026-10-21T08:10:00Z',
    ...overrides,
  });

  const passedWith = (results: ResultRow[]) =>
    portalTests({
      ssm: { status: testStatus({ state: 'passed', lastPassedOn: '2026-10-21' }), results },
    });

  it('shows the two slots and sends the trainee to Semnături while their signature waits', async () => {
    mockQuery(useGetPortalTests, passedWith([result()]));
    mountPortal(signedIn(), '/instruiri');

    const sheet = await screen.findByTestId('training-test-sheet');
    expect(sheet.textContent).toContain('Fișa de test');
    expect(within(sheet).getByTestId('training-test-sheet-slots').textContent).toBe(
      'Semnătura ta: de semnat. Examinatorul: de semnat.'
    );
    expect(within(sheet).getByTestId('training-test-sheet-sign-hint').textContent).toContain(
      'Fișa de test așteaptă semnătura ta, la Semnături.'
    );
    expect(within(sheet).getByTestId('training-test-sheet-sign').getAttribute('href')).toBe(
      '/semneaza'
    );
  });

  it('opens a stored test sheet from a real link, shown inline in a tab', async () => {
    mockQuery(useGetPortalTests, passedWith([result()]));
    mountPortal(signedIn(), '/instruiri');

    await waitFor(() =>
      expect(screen.getByTestId('training-test-sheet-open').getAttribute('href')).toContain(
        '/files/download?'
      )
    );
    const open = screen.getByTestId('training-test-sheet-open');
    const address = new URL(open.getAttribute('href')!);
    expect(address.searchParams.get('source')).toBe('https://files.example.test/signed/test-sheet');
    expect(address.searchParams.get('name')).toBe('Fisa-de-test-TASSM-Pop-Ana-2026-10-21.pdf');
    expect(address.searchParams.get('disposition')).toBe('inline');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(getPortalTestSheetLink).toHaveBeenCalledWith(
      participantId,
      '6f0c3e43-0c1b-4f4b-8a1e-0000000e0002',
      expect.objectContaining({ baseUrl: 'http://localhost:8787' })
    );
    expect(getPortalTestSheet).not.toHaveBeenCalled();
  });

  it('refreshes the slots once opening has drawn up a sheet the pass could not', async () => {
    const notDrawnUp = result({
      sheet: { available: false, signed: { trainee: 'unassigned', examiner: 'unassigned' } },
    });
    mockQuery(useGetPortalTests, passedWith([notDrawnUp]));
    vi.spyOn(window, 'open').mockReturnValue({
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      location: { replace: vi.fn() },
      close: vi.fn(),
    } as never);
    URL.createObjectURL = vi.fn(() => 'blob:test-sheet');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(getPortalTestSheet).mockResolvedValue(new Blob(['%PDF']));
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    mountPortal(signedIn(), '/instruiri');

    await userEvent.click(await screen.findByTestId('training-test-sheet-open'));

    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    const predicate = invalidate.mock.calls.at(-1)![0]!.predicate!;
    expect(predicate({ queryKey: [`/portal/participants/${participantId}/tests`] } as never)).toBe(
      true
    );
    invalidate.mockRestore();
  });

  it('says when the test sheet is not ready', async () => {
    mockQuery(
      useGetPortalTests,
      passedWith([
        result({
          sheet: { available: false, signed: { trainee: 'unassigned', examiner: 'unassigned' } },
        }),
      ])
    );
    vi.spyOn(window, 'open').mockReturnValue({
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      location: { replace: vi.fn() },
      close: vi.fn(),
    } as never);
    vi.mocked(getPortalTestSheet).mockRejectedValue(
      new ApiHttpError(404, {
        error: 'not_found',
        message: 'Nu.',
        reason: 'test_sheet_not_available',
      })
    );
    mountPortal(signedIn(), '/instruiri');
    await userEvent.click(await screen.findByTestId('training-test-sheet-open'));
    expect((await screen.findByTestId('training-test-sheet-error')).textContent).toContain(
      'Fișa de test nu este gata încă'
    );
  });

  it('shows no test sheet for a paper result', async () => {
    mockQuery(
      useGetPortalTests,
      passedWith([
        result({
          source: 'paper',
          attemptId: null,
          sheet: { available: false, signed: { trainee: 'unassigned', examiner: 'unassigned' } },
        }),
      ])
    );
    mountPortal(signedIn(), '/instruiri');
    expect(await screen.findByTestId('training-test-result')).toBeTruthy();
    expect(screen.queryByTestId('training-test-sheet')).toBeNull();
  });
});

describe('the study card', () => {
  it('lists the explanations one per line, then the material, then the start', async () => {
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');

    const page = await screen.findByTestId('test-page');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe(
      'Testul la angajare SSM'
    );
    expect(screen.getAllByTestId('study-card-explanation').map((each) => each.textContent)).toEqual(
      studyCard.explanations
    );
    expect(screen.getByTestId('test-material').textContent).toContain(
      'Materialul de instruire introductiv-generală'
    );
    expect(screen.getByTestId('test-material').textContent).toContain('emis pe 1 oct. 2026');
    expect(screen.getByTestId('test-start').textContent).toBe('Începe testul');
  });

  it('opens the material from a real link, shown inline in a tab', async () => {
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');

    await waitFor(() =>
      expect(screen.getByTestId('test-material-open').getAttribute('href')).toContain(
        '/files/download?'
      )
    );
    const open = screen.getByTestId('test-material-open');
    const address = new URL(open.getAttribute('href')!);
    expect(address.searchParams.get('source')).toBe('https://files.example.test/signed/material');
    expect(address.searchParams.get('name')).toBe('Material de instruire introductiv-generală.pdf');
    expect(address.searchParams.get('disposition')).toBe('inline');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(getPortalMaterialLink).toHaveBeenCalledWith(
      participantId,
      'ssm',
      expect.objectContaining({ baseUrl: 'http://localhost:8787' })
    );
  });

  it('says the material is not issued yet', async () => {
    mockQuery(useGetPortalTestStudyCard, { ...studyCard, material: null });
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    expect((await screen.findByTestId('test-material-missing')).textContent).toContain(
      'Materialul de instruire nu este emis încă'
    );
    expect(screen.queryByTestId('test-material-open')).toBeNull();
  });

  it('says the material is not issued when its link answers 404', async () => {
    vi.mocked(getPortalMaterialLink).mockRejectedValue(
      new ApiHttpError(404, { error: 'not_found', message: 'Nu.', reason: 'material_not_issued' })
    );
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    expect(await screen.findByTestId('test-material-missing')).toBeTruthy();
    expect(screen.queryByTestId('test-material-open')).toBeNull();
  });

  it('resumes a test in progress at its first unanswered question', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: {
          status: testStatus({ state: 'pending', awaitingTest: 'hiring' }),
          inProgress: attempt(firstAttempt.id, 3),
        },
      })
    );
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 3),
    });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');

    await user.click(await screen.findByRole('button', { name: 'Continuă testul' }));

    expect((await screen.findByTestId('test-counter')).textContent).toBe('4 din 10');
    expect(screen.getByTestId('test-question').textContent).toContain('Întrebarea 4');
    expect(startPortalTestAttempt).toHaveBeenCalledWith(
      participantId,
      'ssm',
      'hiring',
      expect.anything()
    );
  });

  it('starts nothing when the test does not await', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: { status: testStatus({ state: 'passed', lastPassedOn: '2026-10-01' }) },
      })
    );
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    expect(await screen.findByTestId('test-not-awaiting')).toBeTruthy();
    expect(screen.queryByTestId('test-start')).toBeNull();
  });

  it('offers no continuation of an attempt left open once the test no longer awaits', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: {
          status: testStatus({ state: 'passed', lastPassedOn: '2026-10-21' }),
          inProgress: attempt(firstAttempt.id, 3),
        },
      })
    );
    mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    expect(await screen.findByTestId('test-not-awaiting')).toBeTruthy();
    expect(screen.queryByTestId('test-start')).toBeNull();
  });

  it('sends an unknown test back to Instruiri', async () => {
    mountPortal(signedIn(), '/instruiri/test/ssm/annual');
    expect(await screen.findByTestId('training-page')).toBeTruthy();
  });
});

describe('the sitting', () => {
  it('replays question and option copy without the participant’s selection', async () => {
    const user = await openSitting();
    const events: unknown[] = [];
    const interactions: IncrementalSource[] = [];
    const stop = record({
      ...portalReplay,
      blockClass: 'ph-no-capture',
      emit(event) {
        events.push(event);
        if (event.type !== EventType.IncrementalSnapshot) return;
        const { data } = event;
        if (
          data.source === IncrementalSource.MouseMove ||
          data.source === IncrementalSource.TouchMove ||
          data.source === IncrementalSource.Input ||
          (data.source === IncrementalSource.MouseInteraction &&
            data.type !== MouseInteractions.Blur)
        ) {
          interactions.push(data.source);
        }
      },
    });
    try {
      await user.click(option('Varianta B'));
      expect(option('Varianta B')).toHaveProperty('checked', true);
      record.takeFullSnapshot();
      expect(interactions).toEqual([]);
      const replay = JSON.stringify(events);
      expect(replay).toContain('Întrebarea 1: ce faci la locul de muncă?');
      expect(replay).toContain('Varianta B');
      expect(replay).toContain('Continuă');
      expect(replay).not.toMatch(/isChecked|data-checked|"checked":true/);
    } finally {
      stop?.();
    }
  });

  it('holds Continuă until an option is chosen, and saves the answer before moving on', async () => {
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');
    expect(screen.getByTestId('test-sitting').textContent).toContain(
      'Pot fi corecte unul sau mai multe răspunsuri.'
    );
    expect(screen.getByTestId('test-next')).toHaveProperty('disabled', true);

    await user.click(screen.getAllByTestId('test-option')[2]!);
    await user.click(option('Varianta A'));
    expect(option('Varianta A')).toHaveProperty('checked', true);
    expect(option('Varianta B')).toHaveProperty('checked', false);
    expect(option('Varianta C')).toHaveProperty('checked', true);
    await user.click(screen.getByTestId('test-next'));

    expect(answerPortalTestAttempt).toHaveBeenCalledWith(
      participantId,
      firstAttempt.id,
      '0',
      { chosen: [0, 2] },
      expect.anything()
    );
    expect((await screen.findByTestId('test-counter')).textContent).toBe('2 din 10');
    expect(screen.getByTestId('test-next')).toHaveProperty('disabled', true);
  });

  it('goes back with the answer kept, and does not save it again unchanged', async () => {
    const user = await openSitting();
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));
    await screen.findByText('2 din 10');

    await user.click(screen.getByTestId('test-back'));
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');
    expect(option('Varianta B')).toHaveProperty('checked', true);
    await user.click(screen.getByTestId('test-next'));
    await screen.findByText('2 din 10');
    expect(answerPortalTestAttempt).toHaveBeenCalledTimes(1);
  });

  it('stays on the question and says so when the answer cannot be saved', async () => {
    vi.mocked(answerPortalTestAttempt).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openSitting();
    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    expect((await screen.findByTestId('test-sitting-error')).textContent).toContain(
      'Nu am putut salva răspunsul'
    );
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');
  });

  it('advances immediately while saving answers in order in the background', async () => {
    const pending: Array<() => void> = [];
    vi.mocked(answerPortalTestAttempt).mockImplementation(
      (_participant, attemptId, questionIndex, { chosen }) =>
        new Promise((resolve) => {
          pending.push(() => {
            const answered = attempt(attemptId);
            answered.questions[Number(questionIndex)]!.chosen = chosen;
            resolve({ attempt: answered });
          });
        })
    );
    const user = await openSitting();
    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));

    expect(screen.getByTestId('test-counter').textContent).toBe('2 din 10');
    expect(option('Varianta B')).toHaveProperty('disabled', false);
    expect(answerPortalTestAttempt).toHaveBeenCalledTimes(1);

    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('3 din 10');
    expect(answerPortalTestAttempt).toHaveBeenCalledTimes(1);

    pending.shift()!();
    await waitFor(() => expect(answerPortalTestAttempt).toHaveBeenCalledTimes(2));
    expect(answerPortalTestAttempt).toHaveBeenNthCalledWith(
      2,
      participantId,
      firstAttempt.id,
      '1',
      { chosen: [1] },
      expect.anything()
    );
    pending.shift()!();

    await user.click(screen.getByTestId('test-back'));
    expect(option('Varianta B')).toHaveProperty('checked', true);
    await user.click(screen.getByTestId('test-back'));
    expect(option('Varianta A')).toHaveProperty('checked', true);
  });

  it('waits for pending answer saves to settle before finishing the test', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 8),
    });
    const pending: Array<() => void> = [];
    vi.mocked(answerPortalTestAttempt).mockImplementation(
      (_participant, attemptId, questionIndex, { chosen }) =>
        new Promise((resolve) => {
          pending.push(() => {
            const answered = attempt(attemptId);
            answered.questions[Number(questionIndex)]!.chosen = chosen;
            resolve({ attempt: answered });
          });
        })
    );
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');

    await user.click(option('Varianta C'));
    await user.click(screen.getByTestId('test-submit'));
    expect(finishPortalTestAttempt).not.toHaveBeenCalled();
    expect(screen.getByTestId('test-submit')).toHaveProperty('disabled', true);

    pending.shift()!();
    await waitFor(() => expect(answerPortalTestAttempt).toHaveBeenCalledTimes(2));
    expect(finishPortalTestAttempt).not.toHaveBeenCalled();

    pending.shift()!();
    await screen.findByTestId('test-result');
    expect(finishPortalTestAttempt).toHaveBeenCalledTimes(1);
  });

  it('jumps back to the failed question with an error banner when a background save fails', async () => {
    let failFirst!: () => void;
    vi.mocked(answerPortalTestAttempt).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          failFirst = () => reject(new TypeError('Failed to fetch'));
        })
    );
    const user = await openSitting();
    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('2 din 10');

    await act(async () => {
      failFirst();
    });

    expect((await screen.findByTestId('test-sitting-error')).textContent).toContain(
      'Nu am putut salva răspunsul'
    );
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');
    expect(option('Varianta A')).toHaveProperty('checked', true);

    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('2 din 10');
    await waitFor(() => expect(answerPortalTestAttempt).toHaveBeenCalledTimes(2));
  });

  it('refuses to finish with a stale server answer when an earlier answer was cleared before a failed save', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 8),
    });
    let rejectQ9!: () => void;
    vi.mocked(answerPortalTestAttempt).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectQ9 = () => reject(new TypeError('Failed to fetch'));
        })
    );
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');

    await user.click(screen.getByTestId('test-back'));
    await user.click(screen.getByTestId('test-back'));
    expect(screen.getByTestId('test-counter').textContent).toBe('8 din 10');
    await user.click(option('Varianta A'));
    expect(option('Varianta A')).toHaveProperty('checked', false);

    await act(async () => {
      rejectQ9();
    });
    expect(await screen.findByTestId('test-sitting-error')).toBeTruthy();
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');
    await user.click(option('Varianta C'));
    await user.click(screen.getByTestId('test-submit'));

    expect(finishPortalTestAttempt).not.toHaveBeenCalled();
    expect(screen.getByTestId('test-counter').textContent).toBe('8 din 10');
    expect(option('Varianta A')).toHaveProperty('checked', false);

    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-submit'));

    await screen.findByTestId('test-result');
    expect(answerPortalTestAttempt).toHaveBeenCalledWith(
      participantId,
      firstAttempt.id,
      '7',
      { chosen: [1] },
      expect.anything()
    );
    expect(finishPortalTestAttempt).toHaveBeenCalledTimes(1);
  });

  it('drains queued answers without finishing when unmounting mid-save', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 8),
    });
    const pending: Array<() => void> = [];
    vi.mocked(answerPortalTestAttempt).mockImplementation(
      (_participant, attemptId, questionIndex, { chosen }) =>
        new Promise((resolve) => {
          pending.push(() => {
            const answered = attempt(attemptId, 8);
            answered.questions[Number(questionIndex)]!.chosen = chosen;
            resolve({ attempt: answered });
          });
        })
    );
    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    await user.click(await screen.findByTestId('test-start'));
    await screen.findByTestId('test-sitting');

    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    await user.click(option('Varianta C'));
    await user.click(screen.getByTestId('test-submit'));
    expect(answerPortalTestAttempt).toHaveBeenCalledTimes(1);

    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    await screen.findByTestId('training-page');

    await act(async () => {
      pending.shift()!();
    });
    await waitFor(() => expect(answerPortalTestAttempt).toHaveBeenCalledTimes(2));
    await act(async () => {
      pending.shift()!();
    });

    expect(finishPortalTestAttempt).not.toHaveBeenCalled();
  });

  it('re-confirms a reverted answer after a failed save response before finishing', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 10),
    });
    vi.mocked(answerPortalTestAttempt).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openSitting();
    await user.click(screen.getByTestId('test-back'));
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(option('Varianta A'));
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));
    expect(await screen.findByTestId('test-sitting-error')).toBeTruthy();
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(option('Varianta B'));
    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));

    await waitFor(() =>
      expect(answerPortalTestAttempt).toHaveBeenNthCalledWith(
        2,
        participantId,
        firstAttempt.id,
        '8',
        { chosen: [0] },
        expect.anything()
      )
    );
  });

  it('drains all queued answers across route navigation and return before resuming', async () => {
    const serverAnswers: number[][] = Array.from({ length: 10 }, () => [0]);
    const pending: Array<() => void> = [];
    vi.mocked(startPortalTestAttempt).mockImplementation(async () => {
      const current = attempt(firstAttempt.id, 10);
      current.questions.forEach((question, at) => {
        question.chosen = [...serverAnswers[at]!];
      });
      return { attempt: current };
    });
    vi.mocked(answerPortalTestAttempt).mockImplementation(
      (_participant, attemptId, questionIndex, { chosen }) =>
        new Promise((resolve) => {
          pending.push(() => {
            serverAnswers[Number(questionIndex)] = [...chosen];
            const current = attempt(attemptId, 10);
            current.questions[Number(questionIndex)]!.chosen = [...chosen];
            resolve({ attempt: current });
          });
        })
    );

    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    await user.click(await screen.findByTestId('test-start'));
    await screen.findByTestId('test-sitting');

    for (let step = 0; step < 9; step += 1) {
      await user.click(screen.getByTestId('test-back'));
    }
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');

    await user.click(option('Varianta A'));
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));

    await user.click(option('Varianta A'));
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));

    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    await screen.findByTestId('training-page');
    await act(() =>
      runtime.router.navigate({
        to: '/instruiri/test/$domain/$test',
        params: { domain: 'ssm', test: 'hiring' },
      })
    );
    await user.click(await screen.findByTestId('test-start'));
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.shift()!();
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.shift()!();
    });

    await screen.findByTestId('test-sitting');
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(2);
    expect(serverAnswers[0]).toEqual([1]);
    expect(serverAnswers[1]).toEqual([1]);
  });

  it('still invalidates test and signing queries if unmounted while finish is in flight', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 10),
    });
    let resolveFinish!: (value: TestAttemptOutcome) => void;
    vi.mocked(finishPortalTestAttempt).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFinish = resolve;
        })
    );
    const invalidateSpy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    await user.click(await screen.findByTestId('test-start'));
    await screen.findByTestId('test-sitting');

    await user.click(screen.getByTestId('test-submit'));
    await waitFor(() => expect(finishPortalTestAttempt).toHaveBeenCalledTimes(1));
    invalidateSpy.mockClear();

    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    await screen.findByTestId('training-page');

    await act(async () => {
      resolveFinish(outcome({ passed: true }));
    });

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalled());
  });

  it('keeps an abandoned save failure until resume succeeds and shows it on that question', async () => {
    const fullAttempt = attempt(firstAttempt.id, 10);
    let rejectQ9!: () => void;
    vi.mocked(startPortalTestAttempt)
      .mockResolvedValueOnce({ attempt: fullAttempt })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ attempt: fullAttempt });
    vi.mocked(answerPortalTestAttempt).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectQ9 = () => reject(new TypeError('Failed to fetch'));
        })
    );

    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/instruiri/test/ssm/hiring');
    await user.click(await screen.findByTestId('test-start'));
    await screen.findByTestId('test-sitting');

    await user.click(screen.getByTestId('test-back'));
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.click(option('Varianta A'));
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));

    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    await screen.findByTestId('training-page');

    await act(async () => {
      rejectQ9();
    });

    await act(() =>
      runtime.router.navigate({
        to: '/instruiri/test/$domain/$test',
        params: { domain: 'ssm', test: 'hiring' },
      })
    );
    await user.click(await screen.findByTestId('test-start'));
    expect(await screen.findByText(/Nu am putut porni testul/)).toBeTruthy();

    await user.click(screen.getByTestId('test-start'));
    await screen.findByTestId('test-sitting');
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');
    expect((await screen.findByTestId('test-sitting-error')).textContent).toContain(
      'Nu am putut salva răspunsul'
    );
  });

  it('drains an in-flight save before resuming after leaving via Înapoi', async () => {
    const serverAnswers: number[][] = Array.from({ length: 10 }, () => []);
    let resolveFirstSave!: () => void;
    vi.mocked(startPortalTestAttempt).mockImplementation(async () => {
      const current = attempt(firstAttempt.id);
      current.questions.forEach((question, at) => {
        question.chosen = [...serverAnswers[at]!];
      });
      return { attempt: current };
    });
    vi.mocked(answerPortalTestAttempt)
      .mockImplementationOnce(
        (_participant, attemptId, questionIndex, { chosen }) =>
          new Promise((resolve) => {
            resolveFirstSave = () => {
              serverAnswers[Number(questionIndex)] = [...chosen];
              const current = attempt(attemptId);
              current.questions[Number(questionIndex)]!.chosen = [...chosen];
              resolve({ attempt: current });
            };
          })
      )
      .mockImplementation(async (_participant, attemptId, questionIndex, { chosen }) => {
        serverAnswers[Number(questionIndex)] = [...chosen];
        const current = attempt(attemptId);
        current.questions[Number(questionIndex)]!.chosen = [...chosen];
        return { attempt: current };
      });

    const user = await openSitting();
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(1);

    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('2 din 10');

    await user.click(screen.getByTestId('test-back'));
    await user.click(screen.getByTestId('test-back'));
    const startButton = await screen.findByTestId('test-start');

    await user.click(startButton);
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstSave();
    });

    await screen.findByTestId('test-sitting');
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('test-counter').textContent).toBe('2 din 10');

    await user.click(screen.getByTestId('test-back'));
    expect(option('Varianta A')).toHaveProperty('checked', true);
    await user.click(option('Varianta A'));
    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));

    await waitFor(() => expect(serverAnswers[0]).toEqual([1]));
  });

  it('guards against an accidental double-tap on Continuă immediately submitting the last question', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 10),
    });
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');

    await user.click(screen.getByTestId('test-back'));
    expect(screen.getByTestId('test-counter').textContent).toBe('9 din 10');

    await user.dblClick(screen.getByTestId('test-next'));
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');
    expect(finishPortalTestAttempt).not.toHaveBeenCalled();
  });

  it('sends the test from the last question and shows a pass', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({
      attempt: attempt(firstAttempt.id, 9),
    });
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('10 din 10');
    expect(screen.queryByTestId('test-next')).toBeNull();

    await user.click(option('Varianta C'));
    await user.click(screen.getByTestId('test-submit'));

    expect(answerPortalTestAttempt).toHaveBeenCalledWith(
      participantId,
      firstAttempt.id,
      '9',
      { chosen: [2] },
      expect.anything()
    );
    expect(finishPortalTestAttempt).toHaveBeenCalledWith(
      participantId,
      firstAttempt.id,
      expect.anything()
    );
    const result = await screen.findByTestId('test-result');
    expect(result.dataset.passed).toBe('true');
    expect(document.activeElement).toBe(result);
    expect(within(result).getByRole('heading', { level: 1 }).textContent).toBe(
      'Ai promovat testul'
    );
    expect(
      screen.getByTestId('test-score').closest('[data-no-replay].ph-no-capture')
    ).not.toBeNull();
    expect(screen.getByTestId('test-score').textContent).toBe('7 din 10 răspunsuri corecte');
    expect(screen.getByTestId('test-result-trainings').getAttribute('href')).toBe('/instruiri');
    expect(screen.getByTestId('test-result-sheet').textContent).toBe(
      'Fișa de test, cu întrebările și răspunsurile tale, așteaptă semnătura ta la Semnături.'
    );
    expect(
      within(screen.getByTestId('test-result-sheet')).getByRole('link').getAttribute('href')
    ).toBe('/semneaza');
  });
});

describe('an outdated portal during the sitting', () => {
  // The mocked API skips the HTTP layer, which opens the dialog before it rejects.
  const outdated = () => {
    act(() => openOutdatedDialog('426'));
    return new ApiHttpError(426, { error: 'client_outdated', message: 'Reload the page.' });
  };

  const safeLine = async () => (await screen.findByTestId('reload-dialog-safe')).textContent;

  it('says which answers are saved and which to tick again when a middle answer is refused', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({ attempt: attempt(firstAttempt.id, 3) });
    vi.mocked(answerPortalTestAttempt).mockImplementationOnce(async () => {
      throw outdated();
    });
    const user = await openSitting();
    expect(screen.getByTestId('test-counter').textContent).toBe('4 din 10');

    await user.click(option('Varianta B'));
    await user.click(screen.getByTestId('test-next'));

    expect(await safeLine()).toBe(
      'Răspunsurile la întrebările 1–3 sunt salvate. După reîncărcare vei bifa din nou răspunsul la întrebarea 4.'
    );
    expect(screen.queryByTestId('test-sitting-error')).toBeNull();
  });

  it('says every answer is saved when the last one was and the sending is refused', async () => {
    vi.mocked(startPortalTestAttempt).mockResolvedValue({ attempt: attempt(firstAttempt.id, 9) });
    vi.mocked(finishPortalTestAttempt).mockImplementationOnce(async () => {
      throw outdated();
    });
    const user = await openSitting();

    await user.click(option('Varianta C'));
    await user.click(screen.getByTestId('test-submit'));

    expect(answerPortalTestAttempt).toHaveBeenCalledTimes(1);
    expect(await safeLine()).toBe(
      'Toate răspunsurile sunt salvate. După reîncărcare trimite testul din nou.'
    );
    expect(screen.queryByTestId('test-sitting-error')).toBeNull();
  });
});

describe('the result', () => {
  const failed = outcome({
    score: 5,
    passed: false,
    mistakes: [
      {
        index: 1,
        text: 'Purtarea echipamentului de protecție este obligatorie?',
        explanation: 'Echipamentul de protecție primit se poartă întotdeauna.',
      },
      { index: 6, text: 'Cine anunță un pericol?', explanation: null },
    ],
  });

  async function failOnce() {
    vi.mocked(startPortalTestAttempt).mockResolvedValueOnce({
      attempt: attempt(firstAttempt.id, 9),
    });
    vi.mocked(finishPortalTestAttempt).mockResolvedValueOnce(failed);
    const user = await openSitting();
    await user.click(option('Varianta A'));
    await user.click(screen.getByTestId('test-submit'));
    await screen.findByTestId('test-result');
    return user;
  }

  it('shows a failed score and each mistake with its explanation, never the right option', async () => {
    await failOnce();
    const result = screen.getByTestId('test-result');
    expect(result.dataset.passed).toBe('false');
    expect(within(result).getByRole('heading', { level: 1 }).textContent).toBe(
      'Nu ai promovat de data aceasta'
    );
    expect(
      screen.getByTestId('test-score').closest('[data-no-replay].ph-no-capture')
    ).not.toBeNull();
    expect(screen.getByTestId('test-score').textContent).toBe('5 din 10 răspunsuri corecte');
    const mistakes = screen.getAllByTestId('test-mistake');
    expect(mistakes).toHaveLength(2);
    expect(mistakes[0]!.textContent).toContain('Întrebarea 2');
    expect(mistakes[0]!.textContent).toContain(
      'Purtarea echipamentului de protecție este obligatorie?'
    );
    expect(within(mistakes[0]!).getByTestId('test-mistake-explanation').textContent).toBe(
      'Echipamentul de protecție primit se poartă întotdeauna.'
    );
    expect(within(mistakes[1]!).queryByTestId('test-mistake-explanation')).toBeNull();
    expect(result.textContent).not.toContain('Varianta');
  });

  it('retakes the test with a new draw from the first question', async () => {
    const user = await failOnce();
    const retake = attempt('6f0c3e43-0c1b-4f4b-8a1e-0000000a0002', 0, 'Altă întrebare');
    vi.mocked(startPortalTestAttempt).mockResolvedValueOnce({ attempt: retake });

    await user.click(screen.getByTestId('test-retake'));

    expect(await screen.findByTestId('test-sitting')).toBeTruthy();
    expect(screen.getByTestId('test-counter').textContent).toBe('1 din 10');
    expect(screen.getByTestId('test-question').textContent).toContain('Altă întrebare 1');
    expect(startPortalTestAttempt).toHaveBeenCalledTimes(2);
  });

  it('goes back to the study card', async () => {
    const user = await failOnce();
    await user.click(screen.getByTestId('test-study'));
    await waitFor(() => expect(screen.getAllByTestId('study-card-explanation')).toHaveLength(2));
  });
});
