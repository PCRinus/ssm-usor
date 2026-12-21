import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type { MeResponse } from '@/api/generated/api';
import { meQueryKey } from '@/features/account/use-me';
import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord } from '@/test/records';

type Choices = NonNullable<MeResponse['analyticsChoices']>;

installFetchMock();

const answer = (granted: boolean, noticeVersion = currentAnalyticsNoticeVersion) => ({
  granted,
  noticeVersion,
  chosenAt: '2026-12-21T10:00:00+00:00',
});
const unanswered: Choices = { analytics: null, replay: null };

function mount(
  me: Partial<MeResponse> = {},
  save?: (purpose: string, store: () => void) => Response | undefined,
  path = '/actualizari',
  readable?: Promise<void>
) {
  vi.stubGlobal('scrollTo', vi.fn());
  let stored = me.analyticsChoices === undefined ? unanswered : me.analyticsChoices;
  const saved: { purpose: string; granted: boolean }[] = [];
  const readMe = () => Response.json(meRecord({ ...me, analyticsChoices: stored }));
  mockApi((init, { pathname }) => {
    if (pathname === '/me') return readable ? readable.then(readMe) : readMe();
    const purpose = /^\/me\/analytics-choices\/(\w+)$/.exec(pathname)?.[1];
    if (!purpose || init?.method !== 'PUT') return undefined;
    const body = JSON.parse(String(init.body)) as { granted: boolean };
    saved.push({ purpose, ...body });
    const store = () => {
      stored = { ...(stored ?? unanswered), [purpose]: answer(body.granted) };
    };
    const failure = save?.(purpose, store);
    if (failure) return failure;
    store();
    return Response.json(stored);
  });
  const { client } = authFixture(makeSession());
  const runtime = mountApp(client, path);
  const withdraw = (purpose: 'analytics' | 'replay') => {
    stored = { ...(stored ?? unanswered), [purpose]: answer(false) };
  };
  return { client, runtime, saved, withdraw, user: userEvent.setup() };
}

const enter = () => screen.findByTestId<HTMLButtonElement>('analytics-consent-enter');
const radio = (testId: string) => screen.getByTestId<HTMLInputElement>(testId);
const shell = () => screen.findByTestId('account-menu');
const failed = () => Response.json({ error: 'internal', message: 'No.' }, { status: 500 });

describe('the analytics questions on the way in', () => {
  it('hold the app back until both are answered, then open the page asked for', async () => {
    const { runtime, saved, user } = mount();
    const button = await enter();
    expect(button.disabled).toBe(true);
    expect(screen.getAllByRole('radio').some((input) => (input as HTMLInputElement).checked)).toBe(
      false
    );
    expect(screen.queryByTestId('account-menu')).toBeNull();

    await user.click(radio('analytics-consent-analytics-yes'));
    expect(button.disabled).toBe(true);
    await user.click(radio('analytics-consent-replay-no'));
    expect(button.disabled).toBe(false);
    expect(saved).toEqual([]);

    await user.click(button);
    await shell();
    expect(saved).toEqual([
      { purpose: 'analytics', granted: true, noticeVersion: currentAnalyticsNoticeVersion },
      { purpose: 'replay', granted: false, noticeVersion: currentAnalyticsNoticeVersion },
    ]);
    expect(
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
    ).toEqual({ analytics: answer(true), replay: answer(false) });
    expect(runtime.router.state.location.pathname).toBe('/actualizari');
  });

  it('are not asked of a person who refused, under whatever notice', async () => {
    mount({ analyticsChoices: { analytics: answer(false, '2026-01-01'), replay: answer(false) } });
    await shell();
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('come back alone for a grant under an earlier notice, beside a refusal', async () => {
    const { saved, user } = mount({
      analyticsChoices: { analytics: answer(false), replay: answer(true, '2026-01-01') },
    });
    const button = await enter();
    expect(screen.queryByTestId('analytics-consent-analytics-no')).toBeNull();
    expect(screen.getByText('Răspunde la întrebare ca să continui.')).toBeTruthy();
    await user.click(radio('analytics-consent-replay-yes'));
    await user.click(button);
    await shell();
    expect(saved).toHaveLength(1);
  });

  it('keep what was saved when the other answer was not, and can be sent again', async () => {
    let fails = true;
    const { runtime, saved, user } = mount({}, (purpose) =>
      fails && purpose === 'replay' ? failed() : undefined
    );
    await user.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-yes'));
    await user.click(await enter());
    const error = await screen.findByTestId('analytics-consent-error');
    expect(error.textContent).toContain('Nu am putut salva răspunsurile.');
    expect((await enter()).disabled).toBe(false);
    expect(
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
    ).toEqual({ analytics: answer(true), replay: null });

    fails = false;
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await shell();
    expect(saved.map(({ purpose }) => purpose)).toEqual(['analytics', 'replay', 'replay']);
  });

  it('are not sent again when the other reply shows them stored', async () => {
    const { saved, user } = mount({}, (purpose, store) => {
      if (purpose !== 'analytics') return undefined;
      store();
      return failed();
    });
    await user.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-yes'));
    await user.click(await enter());
    await screen.findByTestId('analytics-consent-error');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await shell();
    expect(saved.map(({ purpose }) => purpose)).toEqual(['analytics', 'replay']);
  });

  it('are sent though another tab has answered since they were asked', async () => {
    const { runtime, saved, user, withdraw } = mount();
    await enter();
    withdraw('analytics');
    withdraw('replay');
    await act(() => runtime.queryClient.refetchQueries({ queryKey: meQueryKey('user-one') }));
    await user.click(radio('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-no'));
    await user.click(await enter());
    await shell();
    expect(saved.map(({ purpose }) => purpose)).toEqual(['analytics', 'replay']);
  });

  it('cannot be changed once sent, as one may be stored although its reply is lost', async () => {
    const { runtime, user } = mount({}, (purpose, store) => {
      if (purpose !== 'analytics') return undefined;
      store();
      return failed();
    });
    await user.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-no'));
    await user.click(await enter());
    await screen.findByTestId('analytics-consent-error');
    for (const input of screen.getAllByRole<HTMLInputElement>('radio')) {
      expect(input.disabled).toBe(true);
    }
    await user.click(await enter());
    await shell();
    expect(
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
    ).toMatchObject({ replay: { granted: false } });
  });

  it('take the server’s word on a choice withdrawn elsewhere, and nobody’s when none is saved', async () => {
    let fails = true;
    const { runtime, user, withdraw } = mount(
      { analyticsChoices: { analytics: answer(true), replay: null } },
      () => (fails ? failed() : undefined)
    );
    await user.click(await screen.findByTestId('analytics-consent-replay-yes'));
    withdraw('analytics');
    const me = () => runtime.queryClient.getQueryState<MeResponse>(meQueryKey('user-one'));
    const readAt = me()?.dataUpdatedAt;
    await user.click(await enter());
    await screen.findByTestId('analytics-consent-error');
    expect(me()?.dataUpdatedAt).toBe(readAt);

    fails = false;
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await shell();
    expect(me()?.data?.analyticsChoices).toEqual({
      analytics: answer(false),
      replay: answer(true),
    });
  });

  it('let the person in offline, with nothing saved', async () => {
    const { runtime, saved, user } = mount({}, () => {
      throw new TypeError('Failed to fetch');
    });
    const button = await enter();
    onlineManager.setOnline(false);
    onTestFinished(() => onlineManager.setOnline(true));
    await user.click(radio('analytics-consent-analytics-no'));
    await user.click(radio('analytics-consent-replay-no'));
    await user.click(button);
    await screen.findByTestId('analytics-consent-error');
    await user.click(await enter());
    await shell();
    expect(saved).toHaveLength(2);
    expect(
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
    ).toEqual(unanswered);
  });

  it('let the person in when the session cannot be read in time', async () => {
    const { client, saved, user } = mount();
    await user.click(await screen.findByTestId('analytics-consent-analytics-no'));
    await user.click(radio('analytics-consent-replay-no'));
    client.getSession.mockReturnValue(new Promise(() => {}));
    const time = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(time.signal);
    onTestFinished(() => timeout.mockRestore());
    await user.click(await enter());
    expect((await enter()).disabled).toBe(true);
    act(() => time.abort());
    await screen.findByTestId('analytics-consent-error');
    expect((await enter()).disabled).toBe(false);
    expect(saved).toEqual([]);
  });

  it('wait for the next visit of someone who typed before the account was read', async () => {
    let answerMe = () => {};
    const readable = new Promise<void>((resolve) => (answerMe = resolve));
    const { runtime, user } = mount({}, undefined, '/clienti/nou', readable);
    const name = await screen.findByTestId<HTMLInputElement>('client-legal-name');
    await user.type(name, 'Alfa');
    answerMe();
    await waitFor(() =>
      expect(
        runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
      ).toEqual(unanswered)
    );
    expect(screen.getByTestId<HTMLInputElement>('client-legal-name').value).toBe('Alfa');
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('are not asked of an admin acting as a member', async () => {
    mount({
      impersonation: {
        targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
        targetOrganizationId: meRecord().membership!.organization.id,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        targetName: 'Ana Popescu',
      },
    });
    await screen.findByTestId('impersonation-banner');
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });

  it('never cover the app once it shows, though a later read finds them unanswered', async () => {
    const { runtime } = mount({ analyticsChoices: null });
    const read = () => runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'));
    // The shell shows before the account is read, so the first read is what lets the person in.
    await waitFor(() => expect(read()?.analyticsChoices).toBeNull());
    await shell();
    await act(async () => {
      runtime.queryClient.setQueryData(
        meQueryKey('user-one'),
        meRecord({ analyticsChoices: unanswered })
      );
    });
    expect(await shell()).toBeTruthy();
    expect(screen.queryByTestId('analytics-consent')).toBeNull();
  });
});
