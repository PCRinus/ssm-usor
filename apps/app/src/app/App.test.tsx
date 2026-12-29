import { helpTabName } from '@ssm-usor/help-topics/url';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ClientListResponse } from '@/api/generated/api';
import type { AuthClient } from '@/features/auth/auth-store';
import { fetchMock, installFetchMock, mockApi, requestsTo, type Route } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { quietSummary } from '@/test/dashboard-fixture';
import { mountApp } from '@/test/mount';
import { clientListItem, userOnlyMe } from '@/test/records';

installFetchMock();

const dashboard: Route = (_init, { pathname, search }) => {
  if (pathname === '/dashboard/summary') return Response.json(quietSummary);
  if (`${pathname}${search}` === '/clients?page=1&pageSize=25&sort=legalName&order=asc') {
    return Response.json({
      items: [clientListItem()],
      page: 1,
      pageSize: 25,
      total: 1,
      unfilteredTotal: 1,
    } satisfies ClientListResponse);
  }
  return undefined;
};

beforeEach(() => {
  mockApi(dashboard);
});

describe('dashboard authentication and routing', () => {
  it('validates empty fields and email format before contacting Supabase', async () => {
    const { client } = authFixture();
    mountApp(client, '/autentificare');
    const user = userEvent.setup();
    await screen.findByTestId('login-page');
    await user.click(screen.getByTestId('login-submit'));
    expect(await screen.findByTestId('login-email-error')).toBeTruthy();
    expect(screen.getByTestId('login-password-error')).toBeTruthy();
    expect(screen.getByTestId('login-email').getAttribute('aria-invalid')).toBe('true');
    expect(client.signInWithPassword).not.toHaveBeenCalled();
    await user.type(screen.getByTestId('login-email'), 'not-an-email');
    await user.type(screen.getByTestId('login-password'), 'some-password');
    await user.click(screen.getByTestId('login-submit'));
    expect(await screen.findByTestId('login-email-error')).toBeTruthy();
    expect(client.signInWithPassword).not.toHaveBeenCalled();
  });

  it('preserves passwords unchanged and permits retrying a server-rejected form', async () => {
    const { client } = authFixture();
    mountApp(client, '/autentificare');
    const user = userEvent.setup();
    await screen.findByTestId('login-page');
    await user.type(screen.getByTestId('login-email'), 'review@example.test');
    await user.type(screen.getByTestId('login-password'), '  password with spaces  ');
    await user.click(screen.getByTestId('login-submit'));
    await screen.findByTestId('login-auth-error');
    expect(client.signInWithPassword).toHaveBeenCalledWith({
      email: 'review@example.test',
      password: '  password with spaces  ',
      options: { captchaToken: 'turnstile-token-1' },
    });
    client.signInWithPassword.mockResolvedValue({ data: { session: makeSession() }, error: null });
    await user.clear(screen.getByTestId('login-password'));
    await user.type(screen.getByTestId('login-password'), 'correct-password');
    await user.click(screen.getByTestId('login-submit'));
    await screen.findByTestId('dashboard-page');
    expect(client.signInWithPassword).toHaveBeenCalledTimes(2);
    expect(client.signInWithPassword).toHaveBeenLastCalledWith({
      email: 'review@example.test',
      password: 'correct-password',
      options: { captchaToken: 'turnstile-token-2' },
    });
  });

  it('redirects a signed-out direct dashboard visit to login', async () => {
    const { client } = authFixture();
    const runtime = mountApp(client);
    await screen.findByTestId('login-page');
    expect(runtime.router.state.location.pathname).toBe('/autentificare');
    await waitFor(() => expect(document.title).toBe('Autentificare — SSM Ușor'));
    expect(screen.getByTestId('commit-version').textContent).toMatch(/^Versiune \S+$/);
    expect(screen.queryByTestId('dashboard-page')).toBeNull();
  });

  it('waits for restored authentication before showing protected content', async () => {
    const { client } = authFixture();
    let resolve!: (value: Awaited<ReturnType<AuthClient['getSession']>>) => void;
    client.getSession.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    const runtime = mountApp(client);
    expect(screen.getByTestId('auth-loading')).toBeTruthy();
    expect(screen.queryByTestId('login-page')).toBeNull();
    await act(async () => resolve({ data: { session: makeSession() }, error: null }));
    await screen.findByTestId('dashboard-page');
    expect(runtime.router.state.location.pathname).toBe('/dashboard');
  });

  it('shows invalid credentials without navigating or caching the password', async () => {
    const { client } = authFixture();
    const runtime = mountApp(client, '/autentificare');
    const user = userEvent.setup();
    await screen.findByTestId('login-page');
    await user.type(screen.getByTestId('login-email'), 'review@example.test');
    await user.type(screen.getByTestId('login-password'), 'incorrect-password');
    await user.click(screen.getByTestId('login-submit'));
    expect(await screen.findByTestId('login-auth-error')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe('/autentificare');
    expect(runtime.queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('says the security check failed when Supabase refuses the Turnstile token', async () => {
    const { client } = authFixture();
    client.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'captcha protection: request disallowed', code: 'captcha_failed' },
    });
    mountApp(client, '/autentificare');
    const user = userEvent.setup();
    await screen.findByTestId('login-page');
    await user.type(screen.getByTestId('login-email'), 'review@example.test');
    await user.type(screen.getByTestId('login-password'), 'test-password');
    await user.click(screen.getByTestId('login-submit'));
    expect((await screen.findByTestId('login-auth-error')).textContent).toBe(
      'Verificarea de securitate nu a reușit. Reîncarcă pagina și încearcă din nou.'
    );
  });

  it('logs in with the SDK, displays the account, and logs out with an empty query cache', async () => {
    // A member's menu names the organization; only without one does it show the email.
    mockApi(dashboard, { me: userOnlyMe });
    const { client } = authFixture();
    client.signInWithPassword.mockResolvedValue({ data: { session: makeSession() }, error: null });
    const runtime = mountApp(client, '/autentificare');
    const user = userEvent.setup();
    await screen.findByTestId('login-page');
    await user.type(screen.getByTestId('login-email'), 'review@example.test');
    await user.type(screen.getByTestId('login-password'), 'test-password');
    await user.click(screen.getByTestId('login-submit'));
    await screen.findByTestId('dashboard-page');
    expect(client.signInWithPassword).toHaveBeenCalledWith({
      email: 'review@example.test',
      password: 'test-password',
      options: { captchaToken: 'turnstile-token-1' },
    });
    expect(screen.getByText('review@example.test')).toBeTruthy();
    runtime.queryClient.setQueryData(['private-client-data'], { name: 'Private client' });
    await user.click(screen.getByTestId('account-menu'));
    await user.click(screen.getByTestId('account-sign-out'));
    await screen.findByTestId('login-page');
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(runtime.queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(screen.queryByText('review@example.test')).toBeNull();
    await act(async () => runtime.router.navigate({ to: '/dashboard' }));
    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/autentificare'));
  });

  it('keeps the shell and logo when navigating to clients and collapsing navigation', async () => {
    const runtime = mountApp(authFixture(makeSession()).client);
    const user = userEvent.setup();
    await screen.findByTestId('dashboard-page');
    await waitFor(() => expect(document.title).toBe('Dashboard — SSM Ușor'));
    await user.click(screen.getByTestId('nav-clients'));
    await screen.findByTestId('clients-page');
    await waitFor(() => expect(document.title).toBe('Clienți — SSM Ușor'));
    expect(runtime.router.state.location.pathname).toBe('/clienti');
    expect(screen.getByTestId('nav-clients').getAttribute('aria-current')).toBe('page');
    expect(screen.queryByTestId('nav-legislatie-group')).toBeNull();
    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe(
      'collapsed'
    );
    expect(screen.getByRole('banner').contains(screen.getByTestId('app-logo'))).toBe(true);
    expect(screen.getByTestId('commit-version').textContent).toMatch(/^Versiune \S+$/);
    expect(screen.getByTestId('clients-table')).toBeTruthy();
  });

  it('shows the support address when the support chat cannot open', async () => {
    mountApp(authFixture(makeSession()).client);
    const user = userEvent.setup();
    await screen.findByTestId('dashboard-page');
    await user.click(screen.getByTestId('report-problem'));
    const dialog = await screen.findByTestId('report-problem-dialog');
    expect(within(dialog).getByTestId('report-problem-email').textContent).toBe(
      'contact@ssmusor.ro'
    );
    expect(
      within(dialog).getByRole('link', { name: 'Deschide aplicația de email' }).getAttribute('href')
    ).toMatch(/^mailto:contact@ssmusor\.ro\?/);
  });

  it('closes mobile navigation after selecting a page', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(max-width: 767px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-page');
    await user.click(screen.getByTestId('sidebar-toggle'));
    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByTestId('nav-dashboard'));
    await screen.findByTestId('dashboard-page');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem('ssm-usor:sidebar-open')).toBeNull();
  });

  it('opens the help home in the help tab and closes mobile navigation', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(max-width: 767px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-page');
    await user.click(screen.getByTestId('sidebar-toggle'));
    const drawer = await screen.findByRole('dialog');
    const help = within(drawer).getByRole('link', { name: 'Ajutor' });
    expect(help.getAttribute('href')).toBe('http://localhost:4331/');
    expect(help.getAttribute('target')).toBe(helpTabName);
    expect(help.getAttribute('rel')).toBeNull();
    const footerItems = help
      .closest('[data-sidebar="footer"]')!
      .querySelectorAll('[data-sidebar="menu-button"]');
    expect(Array.from(footerItems, (item) => item.textContent?.trim()).slice(0, 3)).toEqual([
      'Actualizări',
      'Ajutor',
      'Raportează o problemă',
    ]);
    const open = vi.fn(() => ({ focus: vi.fn() }));
    vi.stubGlobal('open', open);
    await user.click(help);
    expect(open).toHaveBeenCalledWith('http://localhost:4331/', helpTabName);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it.each(['true', 'false'])(
    'keeps the desktop sidebar preference %s across tablet navigation',
    async (saved) => {
      localStorage.setItem('ssm-usor:sidebar-open', saved);
      const desktop = Object.assign(new EventTarget(), { matches: false });
      const match = window.matchMedia;
      vi.stubGlobal('matchMedia', (query: string) =>
        query === '(width >= 64rem)' ? desktop : match(query)
      );
      mountApp(authFixture(makeSession()).client, '/clienti');
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('sidebar-toggle'));
      const drawer = await screen.findByRole('dialog');
      await user.click(within(drawer).getByTestId('nav-dashboard'));
      await screen.findByTestId('dashboard-page');
      expect(localStorage.getItem('ssm-usor:sidebar-open')).toBe(saved);

      await user.click(screen.getByTestId('sidebar-toggle'));
      await screen.findByRole('dialog');
      const resize = (wide: boolean) => {
        desktop.matches = wide;
        act(() => {
          desktop.dispatchEvent(new Event('change'));
        });
      };
      resize(true);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe(
        saved === 'true' ? 'expanded' : 'collapsed'
      );
      resize(false);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(localStorage.getItem('ssm-usor:sidebar-open')).toBe(saved);
    }
  );

  it('remembers collapsing and expanding the navigation, by the trigger and by the shortcut', async () => {
    mountApp(authFixture(makeSession()).client);
    const user = userEvent.setup();
    await screen.findByTestId('dashboard-page');
    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(localStorage.getItem('ssm-usor:sidebar-open')).toBe('false');
    await user.keyboard('{Control>}b{/Control}');
    expect(document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state')).toBe(
      'expanded'
    );
    expect(localStorage.getItem('ssm-usor:sidebar-open')).toBe('true');
  });

  it('opens with the navigation collapsed when it was left collapsed', async () => {
    localStorage.setItem('ssm-usor:sidebar-open', 'false');
    mountApp(authFixture(makeSession()).client);
    const sidebar = await waitFor(() => {
      const element = document.querySelector('[data-slot="sidebar"]');
      expect(element).not.toBeNull();
      return element!;
    });
    expect(sidebar.getAttribute('data-state')).toBe('collapsed');
  });

  it('keeps the navigation working when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    try {
      mountApp(authFixture(makeSession()).client);
      const user = userEvent.setup();
      await screen.findByTestId('dashboard-page');
      const sidebar = document.querySelector('[data-slot="sidebar"]');
      expect(sidebar?.getAttribute('data-state')).toBe('expanded');
      await user.click(screen.getByTestId('sidebar-toggle'));
      expect(sidebar?.getAttribute('data-state')).toBe('collapsed');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('protects a direct clients visit', async () => {
    const runtime = mountApp(authFixture().client, '/clienti');
    await screen.findByTestId('login-page');
    expect(runtime.router.state.location.pathname).toBe('/autentificare');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('redirects an existing session away from login', async () => {
    const { client } = authFixture(makeSession());
    const runtime = mountApp(client, '/autentificare');
    await screen.findByTestId('dashboard-page');
    expect(runtime.router.state.location.pathname).toBe('/dashboard');
  });

  it('reacts to remote sign-out and removes protected content and cached data', async () => {
    const fixture = authFixture(makeSession());
    const runtime = mountApp(fixture.client);
    await screen.findByTestId('dashboard-page');
    runtime.queryClient.setQueryData(['private-data'], 'private');
    await act(async () => fixture.emit('SIGNED_OUT', null));
    await screen.findByTestId('login-page');
    expect(runtime.queryClient.getQueryData(['private-data'])).toBeUndefined();
    expect(screen.queryByText('review@example.test')).toBeNull();
  });

  it('keeps the session when sign-out fails and offers a retry', async () => {
    const { client } = authFixture(makeSession());
    client.signOut.mockResolvedValue({ error: { message: 'Network unavailable' } });
    const runtime = mountApp(client);
    await screen.findByTestId('dashboard-page');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('account-menu'));
    await user.click(screen.getByTestId('account-sign-out'));
    expect(await screen.findByTestId('sign-out-error')).toBeTruthy();
    expect(screen.getByTestId('sign-out-retry')).toBeTruthy();
    expect(runtime.auth.getSnapshot().session?.user.id).toBe('user-one');
  });

  it('shows a recoverable startup error when session restoration fails', async () => {
    const { client } = authFixture();
    client.getSession.mockRejectedValue(new Error('Network unavailable'));
    mountApp(client);
    expect(await screen.findByTestId('auth-unavailable')).toBeTruthy();
  });

  it('shows an unavailable state when public Supabase configuration is absent', () => {
    mountApp(null);
    expect(screen.getByTestId('auth-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('login-password')).toBeNull();
  });

  it('renders an unknown route without exposing internal errors', async () => {
    mountApp(authFixture().client, '/missing-page');
    await screen.findByTestId('not-found-page');
    await waitFor(() => expect(document.title).toBe('Pagina nu a fost găsită — SSM Ușor'));
    expect(screen.queryByTestId('nav-actualizari')).toBeNull();
    expect(screen.getByRole('link', { name: 'Înapoi la început' }).getAttribute('href')).toBe('/');
  });

  it('shows an unknown address inside the shell to a signed-in member', async () => {
    mountApp(authFixture(makeSession()).client, '/missing-page');
    const notFound = await screen.findByTestId('not-found-page');
    expect(screen.getByTestId('nav-actualizari')).toBeTruthy();
    expect(
      within(notFound).getByRole('link', { name: 'Mergi la Dashboard' }).getAttribute('href')
    ).toBe('/dashboard');
  });

  it('keeps the shell around a page whose data fails to load', async () => {
    const moduleId = '7d1f3d3c-0f7b-4e8e-9d0b-2a3a4b5c6d7e';
    mockApi((_init, url) =>
      url.href.includes(moduleId)
        ? Response.json({ error: 'internal', message: 'boom' }, { status: 500 })
        : undefined
    );
    mountApp(authFixture(makeSession()).client, `/instructiuni/${moduleId}`);
    const error = await screen.findByTestId('route-error-page');
    expect(
      within(error).getByRole('heading', { name: 'Pagina nu a putut fi încărcată' })
    ).toBeTruthy();
    expect(screen.getByTestId('nav-actualizari')).toBeTruthy();
    expect(screen.getByTestId('sidebar-toggle')).toBeTruthy();
  });
});

describe('generated API integration', () => {
  it('loads the dashboard with the session token and uses the refreshed token for subsequent queries', async () => {
    const fixture = authFixture(makeSession());
    const runtime = mountApp(fixture.client);
    await screen.findByTestId('dashboard-todo');
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      `Bearer ${makeSession().access_token}`
    );
    await act(async () =>
      fixture.emit('TOKEN_REFRESHED', { ...makeSession(), access_token: 'refreshed-token' })
    );
    await act(async () => {
      await runtime.queryClient.invalidateQueries();
    });
    expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).get('Authorization')).toBe(
      'Bearer refreshed-token'
    );
    expect(
      JSON.stringify(
        runtime.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.queryKey)
      )
    ).not.toContain('refreshed-token');
  });

  it('does not call the API before signing in', async () => {
    mountApp(authFixture().client);
    await screen.findByTestId('login-page');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows a rejected-session error without retrying 401 responses automatically', async () => {
    const recovered = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async () =>
      Response.json(
        { error: 'unauthorized', message: 'A valid token is required.' },
        { status: 401 }
      )
    );
    mountApp(authFixture(makeSession()).client);
    const error = await screen.findByTestId('dashboard-error');
    expect(error.textContent).toContain('Sesiunea nu mai este validă');
    expect(requestsTo('/dashboard/summary')).toHaveLength(1);
    fetchMock.mockImplementation(recovered);
    await userEvent.setup().click(within(error).getByRole('button', { name: 'Încearcă din nou' }));
    await screen.findByTestId('dashboard-todo');
  });
});
