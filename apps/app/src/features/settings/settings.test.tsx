import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { createBrowserHistory, type RouterHistory } from '@tanstack/react-router';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { MeResponse } from '@/api/generated/api';
import { meQueryKey } from '@/features/account/use-me';
import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord } from '@/test/records';

import { onlySettingsChange, settingsLink } from './settings-search';

installFetchMock();

const widthListeners = new Set<() => void>();
let width = 1280;

function installWidth(start: number) {
  width = start;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === '(max-width: 767px)' ? width < 768 : false;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => widthListeners.delete(listener),
  }));
}

const turnTo = (next: number) =>
  act(() => {
    width = next;
    widthListeners.forEach((listener) => listener());
  });

afterEach(() => vi.unstubAllGlobals());

function mount(path: string, startWidth = 1280, history?: RouterHistory) {
  installWidth(startWidth);
  vi.stubGlobal('scrollTo', vi.fn());
  mockApi((_init, { pathname }) => (pathname === '/me' ? Response.json(meRecord()) : undefined));
  const auth = authFixture(makeSession());
  const runtime = mountApp(auth.client, path, history);
  return {
    auth,
    runtime,
    user: userEvent.setup(),
    href: () => runtime.router.state.location.href,
  };
}

// The memory history goes back without asking the guards; a browser's asks them.
function mountInBrowser(path: string) {
  window.history.pushState(null, '', path);
  const history = createBrowserHistory();
  onTestFinished(() => {
    history.destroy();
    window.history.pushState(null, '', '/');
  });
  return mount(path, 1280, history);
}

async function openFromMenu(user: UserEvent) {
  await user.click(await screen.findByTestId('account-menu'));
  await user.click(await screen.findByTestId('account-settings'));
}

describe('on a desktop', () => {
  it('opens over the page and closes back to it, filters kept', async () => {
    const { runtime, user, href } = mount('/actualizari?luna=2026-11');
    await openFromMenu(user);

    expect(await screen.findByTestId('settings-window')).toBeTruthy();
    expect(href()).toBe('/actualizari?luna=2026-11&setari=profil');
    expect(document.title).toBe('Setări — SSM Ușor');

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(href()).toBe('/actualizari?luna=2026-11'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
    expect(runtime.router.history.location.state.__TSR_index).toBe(0);
  });

  it('asks before a typed password is thrown away', async () => {
    const { user, href } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
    expect(href()).toBe('/actualizari?setari=profil');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(href()).toBe('/actualizari'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });

  it.each(['Escape', 'Back'])('asks on %s when opened from the menu', async (way) => {
    const { runtime, user, href } = mountInBrowser('/actualizari?luna=2026-11');
    await openFromMenu(user);
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');
    const leave = () =>
      way === 'Escape' ? user.keyboard('{Escape}') : act(() => runtime.router.history.back());

    await leave();
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
    expect(window.location.search).toBe('?luna=2026-11&setari=profil');

    await leave();
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(href()).toBe('/actualizari?luna=2026-11'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });

  it('closes at once after a link to a section, on an address that had them open', async () => {
    const { runtime, user, href } = mountInBrowser('/actualizari?setari=profil');
    await screen.findByTestId('new-password');
    await act(() => runtime.router.navigate(settingsLink('ghiduri')));
    await screen.findByTestId('settings-guides');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('settings-window')).toBeNull());
    expect(href()).toBe('/actualizari');
  });

  it('does not hand a typed password to the next person who signs in', async () => {
    const { auth, user } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    act(() => auth.emit('SIGNED_IN', makeSession('user-two')));
    await waitFor(() =>
      expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('')
    );
  });

  it('asks nothing over a current password alone, which browsers fill in', async () => {
    const { user, href } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('current-password'), 'ParolaVeche1');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(href()).toBe('/actualizari'));
  });

  it('keeps what was typed while another section is open', async () => {
    const { user } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    await user.click(screen.getByRole('link', { name: 'Profil' }));
    expect((await screen.findByTestId<HTMLInputElement>('new-password')).value).toBe('ParolaNoua1');
  });

  it('opens nothing for a section that does not exist', async () => {
    mount('/actualizari?setari=altceva');
    await screen.findByTestId('account-menu');
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });
});

describe('on a phone', () => {
  it('takes the place of the page, with the sections as tabs', async () => {
    const { user, href } = mount('/actualizari?setari=profil', 390);
    const page = await screen.findByTestId('settings-page');
    expect(screen.queryByTestId('settings-window')).toBeNull();
    expect(page.parentElement?.querySelector(':scope > .hidden')).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    expect(href()).toBe('/actualizari?setari=ghiduri');
  });

  it('keeps what was typed when the phone is turned', async () => {
    const { user } = mount('/actualizari?setari=profil', 390);
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    turnTo(932);
    await screen.findByTestId('settings-window');
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
  });
});

describe('the SSM Ușor line in documents', () => {
  function mountBranding({
    role = 'owner',
    showsBranding = true,
    canHideBranding = true,
    access = 'full',
    save = () => undefined,
  }: {
    role?: 'owner' | 'specialist';
    showsBranding?: boolean;
    canHideBranding?: boolean;
    access?: 'full' | 'read_only';
    save?: () => Response | undefined;
  } = {}) {
    installWidth(1280);
    vi.stubGlobal('scrollTo', vi.fn());
    const me = meRecord();
    const saved: unknown[] = [];
    mockApi((init, { pathname }) => {
      if (pathname === '/me') {
        return Response.json({
          ...me,
          membership: { ...me.membership!, role },
          subscription: {
            plan: 'start',
            planChosen: true,
            step: 250,
            status: access === 'full' ? 'active' : 'canceled',
            trialEndsAt: null,
            accessUntil: null,
            access,
            deletesAt: null,
          },
        });
      }
      if (pathname !== '/organization/document-branding') return undefined;
      if (init?.method !== 'PUT') return Response.json({ showsBranding, canHideBranding });
      const body = JSON.parse(String(init.body)) as object;
      saved.push(body);
      return save() ?? Response.json({ ...body, canHideBranding });
    });
    mountApp(authFixture(makeSession()).client, '/actualizari?setari=documente');
    return { saved, user: userEvent.setup() };
  }
  const brandingSwitch = () => screen.findByTestId<HTMLButtonElement>('settings-branding-switch');
  const preview = () => screen.getByTestId('settings-branding-preview').getAttribute('aria-label');

  it('lets the owner hide it, saved at once and shown on the sample', async () => {
    const { saved, user } = mountBranding();
    expect((await brandingSwitch()).getAttribute('aria-checked')).toBe('true');
    expect(preview()).toBe('Exemplu de document cu rândul SSM Ușor în subsol');

    await user.click(await brandingSwitch());
    await waitFor(() => expect(saved).toEqual([{ showsBranding: false }]));
    await waitFor(() =>
      expect(preview()).toBe('Exemplu de document fără rândul SSM Ușor în subsol')
    );
    expect((await brandingSwitch()).getAttribute('aria-checked')).toBe('false');
  });

  it('goes back and says so when the change is not saved', async () => {
    const { user } = mountBranding({
      save: () => Response.json({ error: 'internal', message: 'No.' }, { status: 500 }),
    });
    await user.click(await brandingSwitch());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nu am putut salva setarea. Verifică conexiunea și încearcă din nou.'
    );
    expect((await brandingSwitch()).getAttribute('aria-checked')).toBe('true');
  });

  it('names the plan, not the connection, when the trial ended meanwhile', async () => {
    const { user } = mountBranding({
      save: () =>
        Response.json(
          { error: 'forbidden', message: 'No.', reason: 'branding_not_in_plan' },
          { status: 403 }
        ),
    });
    await user.click(await brandingSwitch());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Rândul se poate scoate doar pe planul Profesional.'
    );
  });

  it('is on and locked on Start, with the way to the plans', async () => {
    mountBranding({ canHideBranding: false });
    expect((await brandingSwitch()).disabled).toBe(true);
    expect((await brandingSwitch()).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('settings-branding-plan').textContent).toBe(
      'Disponibil pe Profesional'
    );
    expect(screen.getByRole('link', { name: 'Vezi planurile' }).getAttribute('href')).toContain(
      '/organizatie/abonament/alege'
    );
  });

  it('is locked while the account is read-only, without offering a plan', async () => {
    mountBranding({ canHideBranding: false, access: 'read_only' });
    expect((await brandingSwitch()).disabled).toBe(true);
    expect(screen.getByTestId('settings-branding-read-only')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Vezi planurile' })).toBeNull();
  });

  it('shows a specialist the value and no switch', async () => {
    mountBranding({ role: 'specialist', showsBranding: false });
    expect((await screen.findByTestId('settings-branding-value')).textContent).toBe(
      'Nu se afișează'
    );
    expect(screen.queryByTestId('settings-branding-switch')).toBeNull();
    expect(screen.getByTestId('settings-branding-owner-only')).toBeTruthy();
  });
});

describe('the privacy choices', () => {
  function heldResponse() {
    let resolve!: (response: Response) => void;
    const promise = new Promise<Response>((settle) => (resolve = settle));
    return { promise, resolve };
  }
  type Choices = NonNullable<MeResponse['analyticsChoices']>;
  const unanswered: Choices = { grantedByDefault: true, analytics: null, replay: null };
  const answer = (granted: boolean, noticeVersion = currentAnalyticsNoticeVersion) => ({
    granted,
    noticeVersion,
    chosenAt: '2026-12-17T10:00:00+00:00',
  });

  function mountChoices({
    me = {},
    readMe,
    save,
    width: startWidth = 1280,
  }: {
    me?: Partial<MeResponse>;
    readMe?: () => Response | Promise<Response> | undefined;
    save?: (purpose: string, granted: boolean) => Response | Promise<Response>;
    width?: number;
  } = {}) {
    installWidth(startWidth);
    vi.stubGlobal('scrollTo', vi.fn());
    let stored = unanswered;
    const saved: unknown[] = [];
    mockApi((init, { pathname }) => {
      if (pathname === '/me') {
        return readMe?.() ?? Response.json(meRecord({ analyticsChoices: stored, ...me }));
      }
      const purpose = /^\/me\/analytics-choices\/(\w+)$/.exec(pathname)?.[1];
      if (!purpose || init?.method !== 'PUT') return undefined;
      const body = JSON.parse(String(init.body)) as { granted: boolean; noticeVersion: string };
      saved.push({ purpose, ...body });
      if (save) return save(purpose, body.granted);
      stored = { ...stored, [purpose]: answer(body.granted) };
      return Response.json(stored);
    });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/actualizari?setari=confidentialitate'
    );
    return { runtime, saved, user: userEvent.setup() };
  }
  const choiceSwitch = (name: string) => screen.findByRole('switch', { name });
  const isOn = async (name: string) =>
    (await choiceSwitch(name)).getAttribute('aria-checked') === 'true';
  const analytics = 'Analiza utilizării';
  const replay = 'Înregistrarea sesiunilor';

  it.each([1280, 390])('shows both on before any answer, %i px wide', async (startWidth) => {
    mountChoices({ width: startWidth });
    expect(await isOn(analytics)).toBe(true);
    expect(await isOn(replay)).toBe(true);
    expect(
      screen.getByRole('link', { name: 'Confidențialitate' }).getAttribute('aria-current')
    ).toBe('page');
  });

  it('shows both off before any answer once the default is off', async () => {
    mountChoices({ me: { analyticsChoices: { ...unanswered, grantedByDefault: false } } });
    expect(await isOn(analytics)).toBe(false);
    expect(await isOn(replay)).toBe(false);
  });

  it('shows a grant under an older notice as off', async () => {
    mountChoices({
      me: { analyticsChoices: { ...unanswered, replay: answer(true, '2026-01-01') } },
    });
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(true);
  });

  it('saves each choice on its own and keeps the rest of the account', async () => {
    const { runtime, saved, user } = mountChoices();
    await user.click(await choiceSwitch(replay));
    await waitFor(() =>
      expect(runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))).toEqual(
        meRecord({ analyticsChoices: { ...unanswered, replay: answer(false) } })
      )
    );
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(true);

    await user.click(await choiceSwitch(analytics));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([
      { purpose: 'replay', granted: false, noticeVersion: currentAnalyticsNoticeVersion },
      { purpose: 'analytics', granted: false, noticeVersion: currentAnalyticsNoticeVersion },
    ]);
    await waitFor(async () => expect(await isOn(analytics)).toBe(false));
  });

  it('sends the second choice only after the first is saved', async () => {
    const first = heldResponse();
    const { saved, user } = mountChoices({
      save: (purpose) =>
        purpose === 'replay'
          ? first.promise
          : Response.json({ ...unanswered, analytics: answer(false), replay: answer(false) }),
    });
    await user.click(await choiceSwitch(replay));
    await user.click(await choiceSwitch(analytics));
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(false);
    expect(saved).toHaveLength(1);

    first.resolve(Response.json({ ...unanswered, replay: answer(false) }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(false);
  });

  it('is not undone by an account read that started before the save', async () => {
    const late = heldResponse();
    let reads = 0;
    const { runtime, user } = mountChoices({
      readMe: () => (++reads === 1 ? undefined : late.promise),
    });
    await choiceSwitch(replay);
    act(() => void runtime.queryClient.refetchQueries({ queryKey: meQueryKey('user-one') }));
    await waitFor(() => expect(reads).toBe(2));

    const choices = () =>
      runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))?.analyticsChoices;
    await user.click(await choiceSwitch(replay));
    await waitFor(() => expect(choices()?.replay?.granted).toBe(false));
    await act(async () => {
      late.resolve(Response.json(meRecord({ analyticsChoices: unanswered })));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(choices()?.replay?.granted).toBe(false);
    expect(await isOn(replay)).toBe(false);
  });

  it('goes back and says so when a choice is not saved', async () => {
    const { user } = mountChoices({
      save: () => Response.json({ error: 'internal', message: 'No.' }, { status: 500 }),
    });
    await user.click(await choiceSwitch(analytics));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nu am putut salva alegerea. Verifică conexiunea și încearcă din nou.'
    );
    expect(await isOn(analytics)).toBe(true);
  });

  it('shows no switch when the choices could not be read, and reads them again', async () => {
    let reads = 0;
    const { user } = mountChoices({
      readMe: () =>
        Response.json(meRecord({ analyticsChoices: ++reads === 1 ? null : unanswered })),
    });
    const unread = await screen.findByTestId('settings-analytics-unread');
    expect(unread.textContent).toContain('Nu am putut citi alegerile tale.');
    expect(screen.queryByRole('switch')).toBeNull();

    await user.click(within(unread).getByRole('button', { name: 'Încearcă din nou' }));
    expect(await isOn(analytics)).toBe(true);
  });

  it('can be changed by a specialist while the account is read-only', async () => {
    const { saved, user } = mountChoices({
      me: {
        membership: { ...meRecord().membership!, role: 'specialist' },
        subscription: {
          plan: 'start',
          planChosen: true,
          step: 250,
          status: 'canceled',
          trialEndsAt: null,
          accessUntil: null,
          access: 'read_only',
          deletesAt: null,
        },
      },
    });
    await user.click(await choiceSwitch(replay));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([1280, 390])(
    'is hidden while an admin acts as a member, its own address included, %i px wide',
    async (startWidth) => {
      mountChoices({
        width: startWidth,
        me: {
          impersonation: {
            targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
            targetOrganizationId: '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d',
            expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
            targetName: 'Ana Popescu',
          },
        },
      });
      await screen.findByTestId('new-password');
      expect(screen.getByRole('link', { name: 'Ghiduri' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Confidențialitate' })).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
    }
  );
});

describe('a page that asks before it is left', () => {
  const at = (pathname: string, search: object = {}) => ({ pathname, search });

  it('lets the settings open and close over it, and nothing else', () => {
    const page = at('/clienti/unu/documente-ssm/doi', { section: 'a' });
    const settings = at(page.pathname, { section: 'a', setari: 'profil' });
    expect(onlySettingsChange({ current: page, next: settings })).toBe(true);
    expect(onlySettingsChange({ current: settings, next: page })).toBe(true);
    expect(
      onlySettingsChange({
        current: at(page.pathname, { setari: 'profil', camp: 'full-name' }),
        next: at(page.pathname, { setari: 'profil' }),
      })
    ).toBe(true);
    expect(onlySettingsChange({ current: page, next: at(page.pathname) })).toBe(false);
    expect(
      onlySettingsChange({ current: page, next: at('/dashboard', { setari: 'profil' }) })
    ).toBe(false);
  });

  it('asks when leaving the settings closes a dialog the address holds', () => {
    expect(
      onlySettingsChange({
        current: at('/clienti', { import: true, setari: 'profil' }),
        next: at('/clienti'),
      })
    ).toBe(false);
  });
});
