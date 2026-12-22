import '@/test/api-mock';

import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  setPortalAnalyticsChoice,
  useGetPortalMe,
  useSetPortalAnalyticsChoice,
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
const agreed: Choices = { analytics: answer(true), replay: answer(true) };

const fetchMock = vi.fn<typeof fetch>();
let readMe: () => PortalMeResponse | Promise<PortalMeResponse>;
let save: (purpose: string, granted: boolean) => Response | Promise<Response>;
let saved: unknown[];

const me = (
  analyticsChoices: PortalMeResponse['analyticsChoices'],
  overrides: Parameters<typeof participation>[0] = {}
): PortalMeResponse => ({ ...portalMe(participation(overrides)), analyticsChoices });

beforeEach(async () => {
  stubEmployeePortal();
  // The two hooks under test run for real, over a stubbed network: what matters is the cache.
  const actual = await vi.importActual<typeof import('@/api/generated/api')>('@/api/generated/api');
  vi.mocked(useGetPortalMe).mockImplementation(actual.useGetPortalMe as never);
  vi.mocked(useSetPortalAnalyticsChoice).mockImplementation(
    actual.useSetPortalAnalyticsChoice as never
  );

  let stored = agreed;
  saved = [];
  readMe = () => me(stored);
  save = (purpose, granted) => {
    stored = { ...stored, [purpose]: answer(granted) };
    return Response.json(stored);
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    if (pathname === '/portal/me') return Response.json(await readMe());
    const purpose = /^\/portal\/analytics-choices\/(\w+)$/.exec(pathname)?.[1];
    if (!purpose || init?.method !== 'PUT') throw new Error(`Unexpected request: ${pathname}`);
    const body = JSON.parse(String(init.body)) as { granted: boolean };
    saved.push({ purpose, ...body });
    return save(purpose, body.granted);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  disposeRuntimes();
  vi.unstubAllGlobals();
});

const open = () => ({
  person: userEvent.setup(),
  ...mountPortal(fakeAuthClient(fakeSession()), '/contul-meu'),
});
const choiceSwitch = (name: string) => screen.findByRole('switch', { name });
const isOn = async (name: string) =>
  (await choiceSwitch(name)).getAttribute('aria-checked') === 'true';
const analytics = 'Analiza utilizării';
const replay = 'Înregistrarea sesiunilor';

describe('the privacy choices on Contul meu', () => {
  it('are off without an answer that counts, once the person entered without saving one', async () => {
    readMe = () => me({ analytics: answer(true, '2026-01-01'), replay: null });
    vi.mocked(setPortalAnalyticsChoice).mockRejectedValue(new Error('offline'));
    const { person } = open();
    await person.click(await screen.findByTestId('analytics-consent-analytics-yes'));
    await person.click(screen.getByTestId('analytics-consent-replay-yes'));
    await person.click(screen.getByTestId('analytics-consent-enter'));
    await screen.findByTestId('analytics-consent-error');
    await person.click(screen.getByTestId('analytics-consent-enter'));

    expect(await isOn(analytics)).toBe(false);
    expect(await isOn(replay)).toBe(false);
    expect(screen.getByRole('heading', { name: 'Confidențialitate' })).toBeTruthy();
  });

  it('save one by one and keep the rest of the account', async () => {
    const { person, queryClient } = open();
    await person.click(await screen.findByText(replay));
    await waitFor(() =>
      expect(queryClient.getQueryData(getGetPortalMeQueryKey())).toEqual(
        me({ ...agreed, replay: answer(false) })
      )
    );
    expect(saved).toEqual([
      { purpose: 'replay', granted: false, noticeVersion: currentAnalyticsNoticeVersion },
    ]);
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(true);
  });

  it('are not undone by an account read that started before the save', async () => {
    let answerLate!: (value: PortalMeResponse) => void;
    const late = new Promise<PortalMeResponse>((resolve) => (answerLate = resolve));
    const { person, queryClient } = open();
    await choiceSwitch(replay);
    const read = vi.fn(() => late);
    readMe = read;
    act(() => void queryClient.refetchQueries({ queryKey: getGetPortalMeQueryKey() }));
    await waitFor(() => expect(read).toHaveBeenCalled());

    await person.click(await choiceSwitch(replay));
    const granted = () =>
      queryClient.getQueryData<PortalMeResponse>(getGetPortalMeQueryKey())?.analyticsChoices?.replay
        ?.granted;
    await waitFor(() => expect(granted()).toBe(false));
    await act(async () => {
      answerLate(me(agreed));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(granted()).toBe(false);
  });

  it('go back and say so when one is not saved', async () => {
    save = () => Response.json({ error: 'internal', message: 'No.' }, { status: 500 });
    const { person } = open();
    await person.click(await choiceSwitch(analytics));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nu am putut salva alegerea. Verifică conexiunea la internet și încearcă din nou.'
    );
    expect(await isOn(analytics)).toBe(true);
  });

  it('show no switch when they could not be read, and are read again', async () => {
    readMe = () => me(null);
    const { person } = open();
    const unread = await screen.findByTestId('account-analytics-unread');
    expect(screen.queryByRole('switch')).toBeNull();

    readMe = () => me(agreed);
    await person.click(within(unread).getByRole('button', { name: 'Încearcă din nou' }));
    expect(await isOn(analytics)).toBe(true);
  });

  it('are explained in full one tap away', async () => {
    const { person } = open();
    await person.click(await screen.findByRole('link', { name: 'Ce vedem și de ce' }));
    const page = await screen.findByTestId('analytics-about-page');
    expect(page.textContent).toContain('Ce vedem este legat de contul tău');
    expect(page.textContent).toContain('Numele, datele personale și ce scrii sunt ascunse.');
    expect(page.textContent).toContain('Nu evaluăm pe nimeni după ele');
  });

  it('read in English for a participant who chose it', async () => {
    readMe = () => me(agreed, { language: 'en' });
    const { person } = open();
    expect(await screen.findByRole('heading', { name: 'Privacy' })).toBeTruthy();
    expect(await isOn('Usage analytics')).toBe(true);

    await person.click(await choiceSwitch('Session recordings'));
    await waitFor(async () => expect(await isOn('Session recordings')).toBe(false));
  });
});
