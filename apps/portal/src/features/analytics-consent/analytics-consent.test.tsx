import '@/test/api-mock';

import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { screen, waitFor } from '@testing-library/react';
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
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(me))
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
});
