import '@/test/api-mock';

import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  setPortalAnalyticsChoice,
  useGetPortalMe,
} from '@/api/generated/api';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mountPortal,
  participation,
  portalMe,
  stubEmployeePortal,
} from '@/test/portal';

type Choices = NonNullable<PortalMeResponse['analyticsChoices']>;

const answer = (granted: boolean, noticeVersion = currentAnalyticsNoticeVersion) => ({
  granted,
  noticeVersion,
  chosenAt: '2026-12-21T10:00:00+00:00',
});
const unanswered: Choices = { analytics: null, replay: null };

let me: PortalMeResponse;
let readFails: number | false;

const account = (
  analyticsChoices: PortalMeResponse['analyticsChoices'],
  ...participations: ReturnType<typeof participation>[]
): PortalMeResponse => ({
  ...portalMe(...(participations.length ? participations : [participation()])),
  analyticsChoices,
});

beforeEach(async () => {
  stubEmployeePortal();
  const actual = await vi.importActual<typeof import('@/api/generated/api')>('@/api/generated/api');
  vi.mocked(useGetPortalMe).mockImplementation(actual.useGetPortalMe as never);
  vi.mocked(setPortalAnalyticsChoice).mockImplementation(async (purpose, { granted }) => {
    me = {
      ...me,
      analyticsChoices: { ...(me.analyticsChoices ?? unanswered), [purpose]: answer(granted) },
    };
    return me.analyticsChoices!;
  });
  readFails = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      readFails
        ? Response.json({ error: 'internal', message: 'No.' }, { status: readFails })
        : Response.json(me)
    )
  );
});

afterEach(() => {
  disposeRuntimes();
  vi.unstubAllGlobals();
});

const open = (path = '/') => ({
  person: userEvent.setup(),
  ...mountPortal(fakeAuthClient(fakeSession()), path),
});
const enter = () => screen.findByTestId<HTMLButtonElement>('analytics-consent-enter');
const saves = () =>
  vi
    .mocked(setPortalAnalyticsChoice)
    .mock.calls.map(([purpose, { granted }]) => [purpose, granted]);

describe('the analytics questions on the way into the portal', () => {
  it('hold the portal back until both are answered, then open the page asked for', async () => {
    me = account(unanswered);
    const { person, router, queryClient } = open('/contul-meu');
    expect((await enter()).disabled).toBe(true);
    expect(screen.queryByTestId('portal-bar')).toBeNull();

    await person.click(screen.getByTestId('analytics-consent-analytics-yes'));
    expect((await enter()).disabled).toBe(true);
    await person.click(screen.getByTestId('analytics-consent-replay-no'));
    await person.click(await enter());

    expect(await screen.findByTestId('account-page')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/contul-meu');
    expect(saves()).toEqual([
      ['analytics', true],
      ['replay', false],
    ]);
    expect(
      queryClient.getQueryData<PortalMeResponse>(getGetPortalMeQueryKey())?.analyticsChoices
    ).toEqual({ analytics: answer(true), replay: answer(false) });
  });

  it('come after the privacy notice', async () => {
    me = account(unanswered, participation({ noticeVersion: null }));
    open();
    expect(await screen.findByTestId('privacy-notice')).toBeTruthy();
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('ask only what has no answer under this notice', async () => {
    me = account({ analytics: answer(false), replay: answer(true, '2026-01-01') });
    open();
    await enter();
    expect(screen.queryByTestId('analytics-consent-analytics-no')).toBeNull();
    expect(screen.getByText('Răspunde la întrebare ca să continui.')).toBeTruthy();
  });

  it('let the person in when the choices could not be read', async () => {
    me = account(null);
    open();
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('let the person in after a failed save, and do not ask again in the same visit', async () => {
    const other = participation({
      participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
      clientName: 'Brutăria Veche S.R.L.',
    });
    me = account(unanswered, participation(), other);
    vi.mocked(setPortalAnalyticsChoice).mockRejectedValue(new Error('offline'));
    const { person, router } = open('/alege');
    await person.click(await screen.findByText('Mobilă Bună S.A.'));
    await person.click(await screen.findByTestId('analytics-consent-analytics-no'));
    await person.click(screen.getByTestId('analytics-consent-replay-no'));
    await person.click(await enter());
    await screen.findByTestId('analytics-consent-error');
    await person.click(await enter());
    expect(await screen.findByTestId('portal-home')).toBeTruthy();

    await router.navigate({ to: '/alege' });
    await person.click(await screen.findByText('Brutăria Veche S.R.L.'));
    await waitFor(() => expect(screen.queryByTestId('portal-home')).toBeTruthy());
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('keep the answers that were sent when a later account read fails', async () => {
    me = account(unanswered);
    vi.mocked(setPortalAnalyticsChoice).mockRejectedValue(new Error('offline'));
    const { person, queryClient } = open();
    await person.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await person.click(screen.getByTestId('analytics-consent-replay-no'));
    await person.click(await enter());
    await screen.findByTestId('analytics-consent-error');

    readFails = 500;
    await act(() => queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));
    readFails = false;
    await act(() => queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));

    const yes = screen.getByTestId<HTMLInputElement>('analytics-consent-analytics-yes');
    expect([yes.checked, yes.disabled]).toEqual([true, true]);
  });

  it('never write one account’s answers into the next account’s', async () => {
    me = account(unanswered);
    let reply!: (choices: Choices) => void;
    vi.mocked(setPortalAnalyticsChoice).mockReturnValue(
      new Promise((resolve) => (reply = resolve))
    );
    const auth = fakeAuthClient(fakeSession());
    const person = userEvent.setup();
    const { queryClient } = mountPortal(auth, '/');
    await person.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await person.click(screen.getByTestId('analytics-consent-replay-yes'));
    await person.click(await enter());

    const refusedBoth = { analytics: answer(false), replay: answer(false) };
    me = account(refusedBoth);
    const session = fakeSession();
    const other = { ...session, user: { ...session.user, id: 'user-2' } };
    auth.getSession.mockResolvedValue({ data: { session: other }, error: null });
    const [publish] = auth.onAuthStateChange.mock.calls[0] as unknown as [
      (event: string, session: typeof other) => void,
    ];
    act(() => publish('SIGNED_IN', other));
    await screen.findByTestId('portal-home');
    await act(async () => reply({ analytics: answer(true), replay: answer(true) }));

    expect(
      queryClient.getQueryData<PortalMeResponse>(getGetPortalMeQueryKey())?.analyticsChoices
    ).toEqual(refusedBoth);
  });

  it('stay away with the portal once access is refused, until a read succeeds', async () => {
    me = account({ analytics: answer(false), replay: answer(false) });
    const { queryClient } = open();
    await screen.findByTestId('portal-home');
    const read = () =>
      act(async () => {
        await queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() });
        // React Query tells the screen in a later task.
        await new Promise((resolve) => setTimeout(resolve));
      });

    readFails = 403;
    await read();
    await screen.findByTestId('portal-no-access');
    readFails = 500;
    await read();
    expect(screen.queryByTestId('portal-load-error')).toBeTruthy();

    readFails = false;
    await read();
    await screen.findByTestId('portal-home');
  });

  it('change language after a failed read without passing it for a good one', async () => {
    me = account({ analytics: answer(true), replay: null });
    const { person, queryClient } = open();
    await enter();
    readFails = 500;
    await act(() => queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));

    await person.click(screen.getByTestId('language-en'));
    expect(screen.getByTestId('language-en').getAttribute('aria-pressed')).toBe('true');
    expect(queryClient.getQueryState(getGetPortalMeQueryKey())?.status).toBe('error');
  });

  it('never put a withdrawn grant back when the other answer times out', async () => {
    me = account(unanswered);
    let fail!: (reason: Error) => void;
    vi.mocked(setPortalAnalyticsChoice).mockImplementation(async (purpose) => {
      if (purpose === 'replay') return new Promise((_, reject) => (fail = reject));
      return { analytics: answer(true), replay: null };
    });
    const { person, queryClient } = open();
    const choices = () =>
      queryClient.getQueryData<PortalMeResponse>(getGetPortalMeQueryKey())?.analyticsChoices;
    await person.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await person.click(screen.getByTestId('analytics-consent-replay-yes'));
    await person.click(await enter());
    await waitFor(() => expect(choices()?.analytics?.granted).toBe(true));

    me = account({ analytics: answer(false), replay: null });
    await act(() => queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));
    await act(async () => fail(new Error('timeout')));
    await screen.findByTestId('analytics-consent-error');
    expect(choices()?.analytics?.granted).toBe(false);
  });

  it('never put a withdrawn grant back when its own reply comes late', async () => {
    me = account(unanswered);
    const at = (granted: boolean, minute: number) => ({
      ...answer(granted),
      chosenAt: `2026-12-21T10:0${minute}:00.000Z`,
    });
    let reply!: (choices: Choices) => void;
    vi.mocked(setPortalAnalyticsChoice).mockImplementation(async (purpose) =>
      purpose === 'replay'
        ? new Promise((resolve) => (reply = resolve))
        : { analytics: at(false, 1), replay: null }
    );
    const { person, queryClient } = open();
    const choices = () =>
      queryClient.getQueryData<PortalMeResponse>(getGetPortalMeQueryKey())?.analyticsChoices;
    await person.click(await screen.findByTestId('analytics-consent-analytics-no'));
    await person.click(screen.getByTestId('analytics-consent-replay-yes'));
    await person.click(await enter());
    await waitFor(() => expect(choices()?.analytics?.granted).toBe(false));

    me = account({ analytics: at(false, 1), replay: at(false, 3) });
    await act(() => queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));
    await act(async () => reply({ analytics: null, replay: at(true, 2) }));
    await screen.findByTestId('portal-home');
    expect(choices()).toEqual({ analytics: at(false, 1), replay: at(false, 3) });
  });
});
