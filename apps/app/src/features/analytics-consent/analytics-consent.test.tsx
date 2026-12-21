import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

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
  save?: (purpose: string) => Response | undefined,
  path = '/actualizari'
) {
  vi.stubGlobal('scrollTo', vi.fn());
  let stored = me.analyticsChoices === undefined ? unanswered : me.analyticsChoices;
  const saved: unknown[] = [];
  mockApi((init, { pathname }) => {
    if (pathname === '/me') return Response.json(meRecord({ ...me, analyticsChoices: stored }));
    const purpose = /^\/me\/analytics-choices\/(\w+)$/.exec(pathname)?.[1];
    if (!purpose || init?.method !== 'PUT') return undefined;
    const body = JSON.parse(String(init.body)) as { granted: boolean };
    saved.push({ purpose, ...body });
    const failure = save?.(purpose);
    if (failure) return failure;
    stored = { ...(stored ?? unanswered), [purpose]: answer(body.granted) };
    return Response.json(stored);
  });
  const runtime = mountApp(authFixture(makeSession()).client, path);
  return { runtime, saved, user: userEvent.setup() };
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

  it('come back for a grant under an earlier notice, with the other answer kept', async () => {
    const { user } = mount({
      analyticsChoices: { analytics: answer(false), replay: answer(true, '2026-01-01') },
    });
    const button = await enter();
    expect(radio('analytics-consent-analytics-no').checked).toBe(true);
    expect(radio('analytics-consent-replay-yes').checked).toBe(false);
    await user.click(radio('analytics-consent-replay-yes'));
    expect(button.disabled).toBe(false);
  });

  it('let the person in, or try again, when an answer is not saved', async () => {
    let fails = true;
    const { saved, user } = mount({}, (purpose) =>
      fails && purpose === 'replay' ? failed() : undefined
    );
    await user.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-yes'));
    await user.click(await enter());
    const error = await screen.findByTestId('analytics-consent-error');
    expect(error.textContent).toContain('Nu am putut salva răspunsurile.');
    expect((await enter()).disabled).toBe(false);

    fails = false;
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await shell();
    expect(saved).toHaveLength(4);
  });

  it('enter without saving after a failure', async () => {
    const { runtime, saved, user } = mount({}, failed);
    await user.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await user.click(radio('analytics-consent-replay-yes'));
    await user.click(await enter());
    await screen.findByTestId('analytics-consent-error');
    await user.click(await enter());
    await shell();
    expect(saved).toHaveLength(1);
    expect(
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices
    ).toEqual(unanswered);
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
