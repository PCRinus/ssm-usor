import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { createBrowserHistory, type RouterHistory } from '@tanstack/react-router';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { MeResponse } from '@/api/generated/api';
import { meQueryKey } from '@/features/account/use-me';
import { endWayBack, startWayBack } from '@/features/missing-data/way-back';
import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession, withFactor } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, meRecord } from '@/test/records';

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

  it('keeps a single return bar in the window when a blocked return is cancelled', async () => {
    startWayBack({ userId: 'user-one', clientId, to: 'documents' });
    onTestFinished(endWayBack);
    const { user, href } = mount('/actualizari?setari=profil');
    const dialog = await screen.findByTestId('settings-window');
    await user.type(await screen.findByTestId('profile-full-name'), ' Ana');
    const back = within(dialog).getByRole('button', { name: 'Înapoi la generare' });
    expect(screen.getAllByTestId('way-back-bar')).toHaveLength(1);
    await user.click(back);
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(href()).toBe('/actualizari?setari=profil');
    expect(within(dialog).getByRole('button', { name: 'Înapoi la generare' })).toBe(back);
  });

  it('asks before a typed password is thrown away', async () => {
    const { user, href } = mount('/actualizari?setari=securitate');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
    expect(href()).toBe('/actualizari?setari=securitate');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(href()).toBe('/actualizari'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });

  it.each(['Escape', 'Back'])('asks on %s when opened from the menu', async (way) => {
    const { runtime, user, href } = mountInBrowser('/actualizari?luna=2026-11');
    await openFromMenu(user);
    await user.click(await screen.findByRole('link', { name: 'Securitate' }));
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');
    const leave = () =>
      way === 'Escape' ? user.keyboard('{Escape}') : act(() => runtime.router.history.back());

    await leave();
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
    expect(window.location.search).toBe('?luna=2026-11&setari=securitate');

    await leave();
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(href()).toBe('/actualizari?luna=2026-11'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });

  it('closes at once after a link to a section, on an address that had them open', async () => {
    const { runtime, user, href } = mountInBrowser('/actualizari?setari=securitate');
    await screen.findByTestId('new-password');
    await act(() => runtime.router.navigate(settingsLink('ghiduri')));
    await screen.findByTestId('settings-guides');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('settings-window')).toBeNull());
    expect(href()).toBe('/actualizari');
  });

  it('does not hand a typed password to the next person who signs in', async () => {
    const { auth, user } = mount('/actualizari?setari=securitate');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    act(() => auth.emit('SIGNED_IN', makeSession('user-two')));
    await waitFor(() =>
      expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('')
    );
  });

  it('asks nothing over a current password alone, which browsers fill in', async () => {
    const { user, href } = mount('/actualizari?setari=securitate');
    await user.type(await screen.findByTestId('current-password'), 'ParolaVeche1');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(href()).toBe('/actualizari'));
  });

  it('keeps what was typed while another section is open', async () => {
    const { user } = mount('/actualizari?setari=securitate');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    await user.click(screen.getByRole('link', { name: 'Securitate' }));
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
    const { user } = mount('/actualizari?setari=securitate', 390);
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
  const answer = (granted: boolean) => ({
    granted,
    noticeVersion: currentAnalyticsNoticeVersion,
    chosenAt: '2026-12-21T10:00:00+00:00',
  });
  const granted: Choices = { analytics: answer(true), replay: answer(true) };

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
    let stored = granted;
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

  it.each([1280, 390])('shows both on where the person agreed, %i px wide', async (startWidth) => {
    mountChoices({ width: startWidth });
    expect(await isOn(analytics)).toBe(true);
    expect(await isOn(replay)).toBe(true);
    expect(
      screen.getByRole('link', { name: 'Confidențialitate' }).getAttribute('aria-current')
    ).toBe('page');
  });

  it('saves each choice on its own and keeps the rest of the account', async () => {
    const { runtime, saved, user } = mountChoices();
    await user.click(await choiceSwitch(replay));
    await waitFor(() =>
      expect(runtime.queryClient.getQueryData<MeResponse>(meQueryKey('user-one'))).toEqual(
        meRecord({ analyticsChoices: { ...granted, replay: answer(false) } })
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
          : Response.json({ ...granted, analytics: answer(false), replay: answer(false) }),
    });
    await user.click(await choiceSwitch(replay));
    await user.click(await choiceSwitch(analytics));
    expect(await isOn(replay)).toBe(false);
    expect(await isOn(analytics)).toBe(false);
    expect(saved).toHaveLength(1);

    first.resolve(Response.json({ ...granted, replay: answer(false) }));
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
      late.resolve(Response.json(meRecord({ analyticsChoices: granted })));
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
      readMe: () => Response.json(meRecord({ analyticsChoices: ++reads === 1 ? null : granted })),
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
      await screen.findByTestId('profile-full-name');
      expect(screen.getByRole('link', { name: 'Ghiduri' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Confidențialitate' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Securitate' })).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
    }
  );
});

describe('two-factor authentication', () => {
  function mountSecurity({
    withExistingFactor = false,
    admin = false,
    width: startWidth = 1280,
    impersonating = false,
  }: {
    withExistingFactor?: boolean;
    admin?: boolean;
    width?: number;
    impersonating?: boolean;
  } = {}) {
    installWidth(startWidth);
    vi.stubGlobal('scrollTo', vi.fn());
    const base = makeSession();
    const withAdmin = admin
      ? { ...base, user: { ...base.user, app_metadata: { role: 'admin' } } }
      : base;
    const session = withExistingFactor ? withFactor(withAdmin) : withAdmin;
    const auth = authFixture(session, withExistingFactor ? 'aal2' : 'aal1');
    let recoveryRemaining = withExistingFactor ? 10 : 0;
    mockApi((init, { pathname }) => {
      if (pathname === '/me/two-factor/recovery-codes') {
        if (init?.method === 'POST') {
          recoveryRemaining = 10;
          return Response.json(
            {
              codes: [
                'AB2CD-EF3GH',
                'JK4MN-PQ5RS',
                'TU6VW-XY7Z2',
                'A2B3C-D4E5F',
                'G6H7J-K8M9N',
                'P2Q3R-S4T5U',
                'V6W7X-Y8Z9A',
                'B2C3D-E4F5G',
                'H6J7K-M8N9P',
                'Q2R3S-T4U5V',
              ],
              remaining: 10,
              generatedAt: '2026-12-20T10:00:00.000Z',
            },
            { status: 201 }
          );
        }
        if (init?.method === 'DELETE') {
          recoveryRemaining = 0;
          return new Response(null, { status: 204 });
        }
        return Response.json({
          remaining: recoveryRemaining,
          generatedAt: recoveryRemaining > 0 ? '2026-12-20T10:00:00.000Z' : null,
        });
      }
      if (pathname === '/me') {
        return Response.json(
          meRecord(
            impersonating
              ? {
                  impersonation: {
                    targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
                    targetOrganizationId: '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d',
                    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
                    targetName: 'Ana Popescu',
                  },
                }
              : undefined
          )
        );
      }
      return undefined;
    });
    const runtime = mountApp(auth.client, '/actualizari?setari=securitate');
    return { auth, runtime, user: userEvent.setup() };
  }

  const twoFactorSwitch = () => screen.findByTestId<HTMLButtonElement>('two-factor-switch');

  it.each([1280, 390])(
    'starts off and shows the password card beside it, %i px wide',
    async (w) => {
      mountSecurity({ width: w });
      expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('false');
      expect(screen.getByTestId('change-password-card')).toBeTruthy();
      expect(screen.queryByTestId('change-password-code')).toBeNull();
      expect(screen.getByRole('link', { name: 'Securitate' }).getAttribute('aria-current')).toBe(
        'page'
      );
    }
  );

  it('enrols via QR or secret key, validates the code, and enables 2FA', async () => {
    const { auth, user } = mountSecurity();
    await user.click(await twoFactorSwitch());

    const qr = await screen.findByTestId('two-factor-qr');
    expect(qr.closest('[data-no-replay]')).toBeTruthy();
    const secret = screen.getByTestId('two-factor-secret');
    expect(secret.textContent).toBe('JBSW Y3DP EHPK 3PXP');
    expect(secret.hasAttribute('data-replay-mask')).toBe(true);
    expect(screen.getByTestId('two-factor-pending-status').textContent).toBe(
      'În curs de configurare'
    );

    await user.type(screen.getByTestId('two-factor-setup-code'), '123');
    await user.click(screen.getByTestId('two-factor-verify-submit'));
    expect((await screen.findByTestId('two-factor-setup-code-error')).textContent).toBe(
      'Introdu cele 6 cifre ale codului.'
    );
    expect(auth.client.mfa.challengeAndVerify).not.toHaveBeenCalled();

    await user.clear(screen.getByTestId('two-factor-setup-code'));
    await user.type(screen.getByTestId('two-factor-setup-code'), '000000');
    await user.click(screen.getByTestId('two-factor-verify-submit'));
    expect((await screen.findByTestId('two-factor-setup-code-error')).textContent).toContain(
      'Codul nu este corect'
    );

    await user.type(screen.getByTestId('two-factor-setup-code'), '123456');
    await user.click(screen.getByTestId('two-factor-verify-submit'));

    await waitFor(() => expect(screen.queryByTestId('two-factor-setup')).toBeNull());
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('two-factor-active-status').textContent).toContain('Activă');
    expect(screen.getByTestId('change-password-code')).toBeTruthy();
    expect(await screen.findByText('Autentificarea în doi pași a fost activată.')).toBeTruthy();

    const codesPanel = await screen.findByTestId('two-factor-recovery-codes');
    expect(within(codesPanel).getAllByTestId('recovery-code-item')).toHaveLength(10);
    expect(codesPanel.querySelector('[data-no-replay]')).toBeTruthy();
    await user.click(screen.getByTestId('two-factor-dismiss-codes'));
    await waitFor(() => expect(screen.queryByTestId('two-factor-recovery-codes')).toBeNull());
    expect((await screen.findByTestId('two-factor-recovery-row')).textContent).toContain(
      '10 coduri nefolosite'
    );
  });

  it('regenerates recovery codes after confirmation', async () => {
    const { user } = mountSecurity({ withExistingFactor: true });
    await waitFor(() =>
      expect(screen.getByTestId('two-factor-recovery-row').textContent).toContain(
        '10 coduri nefolosite'
      )
    );

    await user.click(screen.getByTestId('two-factor-generate-codes'));
    await user.click(await screen.findByRole('button', { name: 'Generează coduri noi' }));

    const panel = await screen.findByTestId('two-factor-recovery-codes');
    expect(within(panel).getAllByTestId('recovery-code-item')).toHaveLength(10);
  });

  it('cleans up an unverified factor when setup is cancelled', async () => {
    const { auth, user } = mountSecurity();
    await user.click(await twoFactorSwitch());
    await screen.findByTestId('two-factor-setup');

    await user.click(screen.getByTestId('two-factor-setup-cancel'));
    await waitFor(() => expect(screen.queryByTestId('two-factor-setup')).toBeNull());
    expect(auth.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-new-1' });
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('false');
  });

  it('keeps an open setup when the phone is turned, without enrolling twice', async () => {
    const { auth, user } = mountSecurity({ width: 390 });
    await user.click(await twoFactorSwitch());
    await user.type(await screen.findByTestId('two-factor-setup-code'), '482');

    turnTo(932);
    await screen.findByTestId('settings-window');
    expect(screen.getByTestId<HTMLInputElement>('two-factor-setup-code').value).toBe('482');
    expect(auth.client.mfa.enroll).toHaveBeenCalledTimes(1);
  });

  it('asks before closing settings during an open setup and cleans up on confirm', async () => {
    const { auth, user } = mountSecurity();
    await user.click(await twoFactorSwitch());
    await screen.findByTestId('two-factor-setup');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(screen.queryByTestId('settings-window')).toBeNull());
    expect(auth.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-new-1' });
  });

  it('does not allow discarding or unenrolling a factor once verification is in flight', async () => {
    let releaseVerify!: () => void;
    const verifyGate = new Promise<void>((resolve) => {
      releaseVerify = resolve;
    });
    const { auth, runtime, user } = mountSecurity();
    await user.click(await twoFactorSwitch());
    await user.type(await screen.findByTestId('two-factor-setup-code'), '123456');

    const realVerify = auth.client.mfa.challengeAndVerify.getMockImplementation()!;
    auth.client.mfa.challengeAndVerify.mockImplementationOnce(async (params) => {
      await verifyGate;
      return realVerify(params);
    });
    await user.click(screen.getByTestId('two-factor-verify-submit'));

    act(() => void runtime.router.navigate({ to: '/actualizari' }));
    const confirm = await screen.findByTestId<HTMLButtonElement>('settings-unsaved-confirm');
    expect(confirm.disabled).toBe(true);
    expect(auth.client.mfa.unenroll).not.toHaveBeenCalled();

    releaseVerify();
    await waitFor(() => expect(screen.queryByTestId('two-factor-setup')).toBeNull());
    expect(auth.client.mfa.unenroll).not.toHaveBeenCalled();
  });

  it('requires fresh verification of the current authenticator before replacing it', async () => {
    const { auth, user } = mountSecurity({ withExistingFactor: true });
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('true');

    await user.click(screen.getByTestId('two-factor-reconfigure'));
    await screen.findByTestId('two-factor-reauth');
    expect(auth.client.mfa.enroll).not.toHaveBeenCalled();

    await user.type(screen.getByTestId('two-factor-reauth-code'), '000000');
    await user.click(screen.getByTestId('two-factor-reauth-submit'));
    expect((await screen.findByTestId('two-factor-reauth-code-error')).textContent).toContain(
      'Codul nu este corect'
    );
    expect(auth.client.mfa.enroll).not.toHaveBeenCalled();

    await user.type(screen.getByTestId('two-factor-reauth-code'), '123456');
    await user.click(screen.getByTestId('two-factor-reauth-submit'));

    await screen.findByTestId('two-factor-setup');
    expect(auth.client.mfa.unenroll).not.toHaveBeenCalled();

    await user.type(screen.getByTestId('two-factor-setup-code'), '123456');
    await user.click(screen.getByTestId('two-factor-verify-submit'));

    await waitFor(() => expect(screen.queryByTestId('two-factor-setup')).toBeNull());
    expect(auth.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-one' });
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('true');
    expect(await screen.findByText('Aplicația de autentificare a fost schimbată.')).toBeTruthy();
  });

  it('shows a retry notice instead of success when old factor removal fails during replacement', async () => {
    const { auth, user } = mountSecurity({ withExistingFactor: true });
    await user.click(await screen.findByTestId('two-factor-reconfigure'));
    await user.type(await screen.findByTestId('two-factor-reauth-code'), '123456');
    await user.click(screen.getByTestId('two-factor-reauth-submit'));
    await screen.findByTestId('two-factor-setup');

    auth.client.mfa.unenroll.mockResolvedValueOnce({
      error: { message: 'offline', status: 0 },
    });
    await user.type(screen.getByTestId('two-factor-setup-code'), '123456');
    await user.click(screen.getByTestId('two-factor-verify-submit'));

    expect(await screen.findByTestId('two-factor-cleanup-error')).toBeTruthy();
    expect(screen.queryByText('Aplicația de autentificare a fost schimbată.')).toBeNull();

    await user.click(screen.getByTestId('two-factor-retry-cleanup'));
    await waitFor(() => expect(screen.queryByTestId('two-factor-cleanup-error')).toBeNull());
    expect(await screen.findByText('Aplicația de autentificare a fost schimbată.')).toBeTruthy();
  });

  it('offers a restart action when an unverified setup factor was superseded in another tab, and does not bypass reauth if the other tab finished', async () => {
    const { auth, user } = mountSecurity();
    await user.click(await twoFactorSwitch());
    await screen.findByTestId('two-factor-setup');

    auth.client.mfa.challengeAndVerify.mockResolvedValueOnce({
      data: null,
      error: { message: 'Factor not found', code: 'mfa_factor_not_found', status: 404 },
    });
    await user.type(screen.getByTestId('two-factor-setup-code'), '123456');
    await user.click(screen.getByTestId('two-factor-verify-submit'));

    const restart = await screen.findByTestId('two-factor-restart-setup');
    const enrollCallsBeforeRestart = auth.client.mfa.enroll.mock.calls.length;

    auth.client.mfa.listFactors.mockResolvedValueOnce({
      data: {
        all: [
          {
            id: 'factor-other-tab',
            factor_type: 'totp',
            status: 'verified',
            created_at: '2026-12-19T11:00:00Z',
          },
        ],
      },
      error: null,
    });
    await user.click(restart);

    await waitFor(() => expect(screen.queryByTestId('two-factor-setup')).toBeNull());
    expect(auth.client.mfa.enroll).toHaveBeenCalledTimes(enrollCallsBeforeRestart);
  });

  it('requires a fresh code before disabling 2FA and hides the password code field afterwards', async () => {
    const { auth, user } = mountSecurity({ withExistingFactor: true });
    expect(await screen.findByTestId('change-password-code')).toBeTruthy();

    await user.click(await twoFactorSwitch());
    await screen.findByTestId('two-factor-disable-dialog');

    await user.type(screen.getByTestId('two-factor-disable-code'), '000000');
    await user.click(screen.getByTestId('two-factor-disable-confirm'));
    expect((await screen.findByTestId('two-factor-disable-code-error')).textContent).toContain(
      'Codul nu este corect'
    );
    expect(auth.client.mfa.unenroll).not.toHaveBeenCalled();

    await user.type(screen.getByTestId('two-factor-disable-code'), '123456');
    await user.click(screen.getByTestId('two-factor-disable-confirm'));

    await waitFor(() => expect(screen.queryByTestId('two-factor-disable-dialog')).toBeNull());
    expect(auth.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-one' });
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByTestId('change-password-code')).toBeNull();
    expect(await screen.findByText('Autentificarea în doi pași a fost oprită.')).toBeTruthy();
  });

  it('shows a refresh retry instead of success when refreshSession fails after disabling', async () => {
    const { auth, user } = mountSecurity({ withExistingFactor: true });
    await user.click(await twoFactorSwitch());
    await screen.findByTestId('two-factor-disable-dialog');

    auth.client.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'offline', status: 0 },
    });
    await user.type(screen.getByTestId('two-factor-disable-code'), '123456');
    await user.click(screen.getByTestId('two-factor-disable-confirm'));

    expect(await screen.findByTestId('two-factor-refresh-error')).toBeTruthy();
    expect(screen.queryByText('Autentificarea în doi pași a fost oprită.')).toBeNull();

    await user.click(screen.getByTestId('two-factor-retry-refresh'));
    await waitFor(() => expect(screen.queryByTestId('two-factor-refresh-error')).toBeNull());
    expect((await twoFactorSwitch()).getAttribute('aria-checked')).toBe('false');
  });

  it('notes admin-area re-enrolment when a platform admin opens the disable dialog', async () => {
    const { user } = mountSecurity({ withExistingFactor: true, admin: true });
    await user.click(await twoFactorSwitch());
    const dialog = await screen.findByTestId('two-factor-disable-dialog');
    expect(dialog.textContent).toContain('zona de administrare');
  });

  it('is hidden while an admin acts as a member', async () => {
    mountSecurity({ impersonating: true });
    await screen.findByTestId('profile-full-name');
    expect(screen.queryByTestId('settings-two-factor')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Securitate' })).toBeNull();
  });

  it('fails closed without rendering credential controls while /me is pending or fails', async () => {
    installWidth(1280);
    vi.stubGlobal('scrollTo', vi.fn());
    let resolveMe!: (response: Response) => void;
    let attempt = 0;
    mockApi((_init, { pathname }) => {
      if (pathname !== '/me') return undefined;
      attempt += 1;
      if (attempt === 1) return new Promise<Response>((resolve) => (resolveMe = resolve));
      return Response.json({ error: 'internal' }, { status: 500 });
    });
    mountApp(authFixture(makeSession()).client, '/actualizari?setari=securitate');

    expect(await screen.findByTestId('security-loading')).toBeTruthy();
    expect(screen.queryByTestId('settings-two-factor')).toBeNull();
    expect(screen.queryByTestId('change-password-card')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Securitate' })).toBeNull();

    resolveMe(Response.json({ error: 'internal' }, { status: 500 }));
    expect(await screen.findByText('Nu am putut încărca setările de securitate.')).toBeTruthy();
    expect(screen.queryByTestId('settings-two-factor')).toBeNull();
    expect(screen.queryByTestId('change-password-card')).toBeNull();
  });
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

  it('asks when leaving the settings changes the list filter', () => {
    expect(
      onlySettingsChange({
        current: at('/clienti', { q: 'client', setari: 'profil' }),
        next: at('/clienti'),
      })
    ).toBe(false);
  });
});
