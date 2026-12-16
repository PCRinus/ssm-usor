import type { Session } from '@supabase/supabase-js';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { InvitationLookupResponse } from '@/api/generated/api';
import { installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { disposeRuntimes, mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

const captured = vi.hoisted(() => vi.fn());
vi.mock('@/app/observability/posthog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/observability/posthog')>()),
  captureAsMember: captured,
}));

const organization = { id: '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d', name: 'Protect SSM SRL' };

function mockApi({ member = true, profile = true } = {}) {
  mockRoutes(
    (_init, { pathname }) => {
      if (pathname === '/me/invitations') return Response.json({ items: [] });
      if (pathname === '/invitations/lookup') {
        return Response.json({
          organizationName: 'Protect SSM SRL',
          email: meResponse.user.email,
          role: 'specialist',
          status: 'open',
          inviterName: 'Ana Popescu',
          accountExists: true,
          expiresAt: '2026-11-26T10:00:00.000Z',
        } satisfies InvitationLookupResponse);
      }
    },
    {
      me: meRecord({
        profile: profile
          ? {
              fullName: 'Ana Popescu',
              professionalTitle: null,
              termsVersion: null,
              termsAcceptedAt: null,
            }
          : null,
        membership: member ? { organization, role: 'owner' } : null,
      }),
    }
  );
}

function googleSession({ newAccount = false } = {}): Session {
  const session = makeSession();
  const now = new Date().toISOString();
  return {
    ...session,
    user: {
      ...session.user,
      app_metadata: { provider: 'google', providers: ['google'] },
      user_metadata: { full_name: 'Ioana Marinescu', name: 'Ioana Marinescu' },
      ...(newAccount ? { created_at: now } : {}),
      last_sign_in_at: now,
    },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

installFetchMock();

beforeEach(() => {
  mockApi();
  sessionStorage.clear();
  captured.mockReset();
});

describe('Google button', () => {
  it('is on the registration page and sends Google back to the callback', async () => {
    const auth = authFixture();
    mountApp(auth.client, '/inregistrare');
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('google-sign-in'));

    expect(auth.client.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  });

  it('is not on the login page unless the registration flag is on', async () => {
    mountApp(authFixture().client, '/autentificare');

    await screen.findByTestId('login-page');
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });

  it('is on the login page when the registration flag is on', async () => {
    vi.stubEnv('VITE_REGISTRATION_LINK', 'true');
    mountApp(authFixture().client, '/autentificare');

    expect(await screen.findByTestId('google-sign-in')).toBeTruthy();
  });

  it('says so when Google cannot be opened', async () => {
    const auth = authFixture();
    auth.client.signInWithOAuth.mockResolvedValue({ error: { message: 'offline' } });
    mountApp(auth.client, '/inregistrare');
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('google-sign-in'));

    expect(await screen.findByTestId('google-sign-in-error')).toBeTruthy();
  });
});

describe('Google callback', () => {
  it('exchanges the code once and opens the app', async () => {
    const auth = authFixture();
    auth.client.exchangeCodeForSession.mockResolvedValue({
      data: { session: googleSession() },
      error: null,
    });
    const runtime = mountApp(auth.client, '/auth/callback?code=code-abc');

    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/dashboard'));
    expect(auth.client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(auth.client.exchangeCodeForSession).toHaveBeenCalledWith('code-abc');
  });

  it('sends a new account to onboarding with the name from Google, and counts the signup', async () => {
    mockApi({ member: false, profile: false });
    const auth = authFixture();
    auth.client.exchangeCodeForSession.mockResolvedValue({
      data: { session: googleSession({ newAccount: true }) },
      error: null,
    });
    const runtime = mountApp(auth.client, '/auth/callback?code=code-abc');

    await screen.findByTestId('onboarding-page');
    expect(runtime.router.state.location.pathname).toBe('/configurare');
    expect(screen.getByTestId<HTMLInputElement>('onboarding-full-name').value).toBe(
      'Ioana Marinescu'
    );
    expect(captured).toHaveBeenCalledExactlyOnceWith('user-one', 'signed_up', { method: 'google' });
  });

  it('does not count a signup for an account that already existed', async () => {
    const auth = authFixture();
    auth.client.exchangeCodeForSession.mockResolvedValue({
      data: { session: googleSession() },
      error: null,
    });
    const runtime = mountApp(auth.client, '/auth/callback?code=code-abc');

    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/dashboard'));
    expect(captured).not.toHaveBeenCalled();
  });

  it('returns to the invitation the sign-in started from', async () => {
    vi.stubEnv('VITE_REGISTRATION_LINK', 'true');
    const auth = authFixture();
    mountApp(auth.client, '/autentificare?invitation=token-xyz');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('google-sign-in'));
    disposeRuntimes();

    auth.client.exchangeCodeForSession.mockResolvedValue({
      data: { session: googleSession() },
      error: null,
    });
    const runtime = mountApp(auth.client, '/auth/callback?code=code-abc');

    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/invitatie'));
    expect(runtime.router.state.location.search).toEqual({ token: 'token-xyz' });
  });

  it('goes back to the page it started from when the person cancels at Google', async () => {
    const auth = authFixture();
    mountApp(auth.client, '/inregistrare');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('google-sign-in'));
    disposeRuntimes();

    const runtime = mountApp(auth.client, '/auth/callback?error=access_denied');

    await screen.findByTestId('register-page');
    expect(runtime.router.state.location.pathname).toBe('/inregistrare');
    expect(auth.client.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('explains a refusal Supabase reports as access_denied', async () => {
    mountApp(authFixture().client, '/auth/callback?error=access_denied&error_code=signup_disabled');

    await screen.findByTestId('google-callback-failed');
  });

  it('explains a code Supabase refuses', async () => {
    mountApp(authFixture().client, '/auth/callback?code=used-code');

    await screen.findByTestId('google-callback-failed');
    expect(screen.getByTestId('google-callback-retry').getAttribute('href')).toBe('/autentificare');
  });
});

describe('password card for an account made with Google', () => {
  it('offers a link that sets a first password', async () => {
    const auth = authFixture(googleSession());
    mountApp(auth.client, '/dashboard?setari=profil');
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('set-password-send'));

    expect(await screen.findByTestId('set-password-sent')).toBeTruthy();
    expect(auth.client.resetPasswordForEmail).toHaveBeenCalledWith('review@example.test', {
      captchaToken: 'turnstile-token-1',
    });
  });

  it('is not offered to an account with a password', async () => {
    mountApp(authFixture(makeSession()).client, '/dashboard?setari=profil');

    await screen.findByTestId('change-password-card');
    expect(screen.queryByTestId('set-password-notice')).toBeNull();
  });
});
