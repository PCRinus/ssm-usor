import '@/test/api-mock';

import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseDeviceLocale } from '@/features/language/locale';
import { chooseTheme } from '@/features/theme/theme';
import { disposeRuntimes, fakeAuthClient, mountPortal } from '@/test/portal';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  disposeRuntimes();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function user() {
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

async function requestCode(client: ReturnType<typeof fakeAuthClient>, address: string) {
  const person = user();
  mountPortal(client, '/sign-in');
  await person.type(await screen.findByTestId('sign-in-address'), address);
  await person.click(screen.getByTestId('sign-in-request'));
  return person;
}

const sameAnswer = /Dacă adresa are cont în portal, primești codul pe email la/;

describe('signing in with a code', () => {
  it('asks for an email code without creating an account', async () => {
    const client = fakeAuthClient();
    await requestCode(client, '  Ana@Example.ro ');

    expect(await screen.findByTestId('sign-in-code-sent')).toHaveProperty(
      'textContent',
      expect.stringMatching(sameAnswer)
    );
    expect(screen.getByTestId('sign-in-code-target').textContent).toBe('ana@example.ro');
    expect(client.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.ro',
      options: { shouldCreateUser: false, captchaToken: 'turnstile-token-1' },
    });
  });

  it('asks for an SMS code at the phone in E.164, Romania by default', async () => {
    const client = fakeAuthClient();
    await requestCode(client, '0721 234 567');

    expect((await screen.findByTestId('sign-in-code-target')).textContent).toBe('+40 721 234 567');
    expect(client.signInWithOtp).toHaveBeenCalledWith({
      phone: '+40721234567',
      options: { shouldCreateUser: false, captchaToken: 'turnstile-token-1' },
    });
  });

  it('says a foreign number gets no SMS, without asking Supabase', async () => {
    const client = fakeAuthClient();
    await requestCode(client, '+373 69 123 456');

    expect((await screen.findByTestId('sign-in-address-error')).textContent).toContain(
      'Codurile prin SMS pleacă doar spre numere din România (+40).'
    );
    expect(screen.queryByTestId('sign-in-code')).toBeNull();
    expect(client.signInWithOtp).not.toHaveBeenCalled();
  });

  it('refuses a number too short for its country', async () => {
    const client = fakeAuthClient();
    await requestCode(client, '0721 234');

    expect((await screen.findByTestId('sign-in-address-error')).textContent).toContain(
      'de exemplu 0721 234 567'
    );
    expect(client.signInWithOtp).not.toHaveBeenCalled();
  });

  it.each([
    ['a number that was texted', null],
    [
      'a number nobody invited',
      { message: 'Signups not allowed for otp', code: 'otp_disabled', status: 422 },
    ],
    ['a rate limit', { message: 'Too many requests', status: 429 }],
    [
      'a number the SMS hook refuses',
      { message: 'Codes are not texted during a trial; sign in with your email.', status: 403 },
    ],
    ['a code that could not be texted', { message: 'Error sending SMS', status: 500 }],
  ])('answers %s with the same words for every number', async (_case, error) => {
    const client = fakeAuthClient();
    if (error) client.signInWithOtp.mockResolvedValue({ error } as never);
    await requestCode(client, '0721 234 567');

    expect((await screen.findByTestId('sign-in-code-sent')).textContent).toBe(
      'Dacă numărul are cont în portal, primești codul prin SMS la +40 721 234 567.'
    );
    expect(screen.getByTestId('sign-in-code')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['an address nobody invited', { message: 'Signups not allowed for otp', status: 422 }],
    ['a refused email', { message: 'Error sending email', status: 500 }],
  ])('answers %s exactly like a known address', async (_case, error) => {
    const client = fakeAuthClient();
    client.signInWithOtp.mockResolvedValue({ error } as never);
    await requestCode(client, 'ana@example.ro');

    expect((await screen.findByTestId('sign-in-code-sent')).textContent).toMatch(sameAnswer);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the request failed only when it never reached Supabase', async () => {
    const client = fakeAuthClient();
    client.signInWithOtp.mockResolvedValue({
      error: { message: 'Failed to fetch', status: 0 },
    } as never);
    await requestCode(client, 'ana@example.ro');

    expect((await screen.findByTestId('sign-in-address-error')).textContent).toContain(
      'Cererea nu a putut fi trimisă'
    );
    expect(screen.queryByTestId('sign-in-code')).toBeNull();
  });

  it('says the security check failed when Supabase refuses the Turnstile token', async () => {
    const client = fakeAuthClient();
    client.signInWithOtp.mockResolvedValue({
      error: {
        message: 'captcha protection: request disallowed',
        code: 'captcha_failed',
        status: 400,
      },
    } as never);
    await requestCode(client, 'ana@example.ro');

    expect((await screen.findByTestId('sign-in-address-error')).textContent).toContain(
      'Verificarea de securitate nu a reușit'
    );
    expect(screen.queryByTestId('sign-in-code')).toBeNull();
  });

  it('refuses an address that is neither an email nor a phone number', async () => {
    const client = fakeAuthClient();
    await requestCode(client, '12');

    expect(await screen.findByTestId('sign-in-address-error')).toBeTruthy();
    expect(client.signInWithOtp).not.toHaveBeenCalled();
  });

  it('lets another code be asked for only after a minute', async () => {
    const client = fakeAuthClient();
    const person = await requestCode(client, 'ana@example.ro');
    const resend = await screen.findByTestId('sign-in-resend');

    expect(resend).toHaveProperty('disabled', true);
    expect(resend.textContent).toBe('Alt cod în 60 s');
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(resend.textContent).toBe('Alt cod în 30 s');
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(resend).toHaveProperty('disabled', false);

    await person.click(resend);
    expect(client.signInWithOtp).toHaveBeenCalledTimes(2);
    const [first, second] = client.signInWithOtp.mock.calls.map(
      ([call]) => call.options.captchaToken
    );
    expect(second).toMatch(/^turnstile-token-/);
    expect(second).not.toBe(first);
    expect(await screen.findByTestId('sign-in-code-resent')).toBeTruthy();
    expect(screen.getByTestId('sign-in-resend').textContent).toBe('Alt cod în 60 s');
  });

  it('waits for Intră before verifying the email code, then opens the portal', async () => {
    const client = fakeAuthClient();
    const person = await requestCode(client, 'ana@example.ro');

    await person.type(await screen.findByTestId('sign-in-code'), '123456');
    expect(client.verifyOtp).not.toHaveBeenCalled();
    await person.click(screen.getByTestId('sign-in-verify'));

    expect(client.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@example.ro',
      token: '123456',
      type: 'email',
    });
    expect(await screen.findByTestId('portal-loading')).toBeTruthy();
  });

  it('verifies an SMS code as such', async () => {
    const client = fakeAuthClient();
    const person = await requestCode(client, '+40 721 234 567');

    await person.type(await screen.findByTestId('sign-in-code'), '654321{Enter}');

    expect(client.verifyOtp).toHaveBeenCalledWith({
      phone: '+40721234567',
      token: '654321',
      type: 'sms',
    });
  });

  it('says a wrong or expired code is wrong and lets the person try again', async () => {
    const client = fakeAuthClient();
    client.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Token has expired or is invalid', status: 403, code: 'otp_expired' },
    } as never);
    const person = await requestCode(client, 'ana@example.ro');
    const code = await screen.findByTestId('sign-in-code');

    await person.type(code, '111111{Enter}');
    expect((await screen.findByTestId('sign-in-code-error')).textContent).toContain(
      'Codul nu este corect sau a expirat'
    );

    await person.clear(code);
    await person.type(code, '222222{Enter}');
    await waitFor(() => expect(client.verifyOtp).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('portal-loading')).toBeTruthy();
  });

  it('sends an eight-digit code as typed and keeps no more than eight digits', async () => {
    const client = fakeAuthClient();
    const person = await requestCode(client, 'ana@example.ro');

    await person.type(await screen.findByTestId('sign-in-code'), '123456789');
    expect(screen.getByTestId('sign-in-code')).toHaveProperty('value', '12345678');
    await person.keyboard('{Enter}');

    expect(client.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@example.ro',
      token: '12345678',
      type: 'email',
    });
  });

  it('asks for the whole code before verifying', async () => {
    const client = fakeAuthClient();
    const person = await requestCode(client, 'ana@example.ro');

    await person.type(await screen.findByTestId('sign-in-code'), '12a3');
    expect(screen.getByTestId('sign-in-code')).toHaveProperty('value', '123');
    await person.click(screen.getByTestId('sign-in-verify'));

    expect(screen.getByTestId('sign-in-code-error').textContent).toBe(
      'Scrie toate cifrele din cod.'
    );
    expect(client.verifyOtp).not.toHaveBeenCalled();
  });

  it('goes back to the address to use another one', async () => {
    const person = await requestCode(fakeAuthClient(), 'ana@example.ro');

    await person.click(await screen.findByTestId('sign-in-change-address'));

    expect(screen.getByTestId('sign-in-address')).toHaveProperty('value', 'ana@example.ro');
  });
});

describe('the security check', () => {
  function drawn() {
    return vi.mocked(window.turnstile!.render).mock.lastCall![1];
  }

  it.each([
    [299, 'compact'],
    [300, 'flexible'],
  ])('fits a form %i px wide', async (width, size) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    mountPortal(fakeAuthClient(), '/sign-in');

    await waitFor(() => expect(drawn().size).toBe(size));
  });

  it('follows the theme and the language chosen on the page, and still gives a token', async () => {
    const client = fakeAuthClient();
    const person = user();
    mountPortal(client, '/sign-in');
    await waitFor(() => expect(drawn()).toMatchObject({ theme: 'light', language: 'ro' }));

    act(() => {
      chooseTheme('dark');
      chooseDeviceLocale('en');
    });
    await waitFor(() => expect(drawn()).toMatchObject({ theme: 'dark', language: 'en' }));

    await person.type(screen.getByTestId('sign-in-address'), 'ana@example.ro');
    await person.click(screen.getByTestId('sign-in-request'));
    expect(await screen.findByTestId('sign-in-code-sent')).toBeTruthy();
    act(() => {
      chooseTheme('auto');
      chooseDeviceLocale('ro');
    });
  });
});
