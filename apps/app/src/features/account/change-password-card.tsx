import { useCaptcha } from '@ssm-usor/spa-runtime/captcha';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { Field } from '@/components/form-field';
import { PasswordInput } from '@/components/password-input';
import { SectionCard } from '@/components/section-card';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useAuth } from '@/features/auth/auth-context';
import { newPasswordErrorMessage } from '@/features/auth/auth-errors';
import { hasSecondFactor, SecondFactorError } from '@/features/auth/auth-store';
import { newPasswordHint } from '@/features/auth/password-schema';
import { codeFailureMessages } from '@/features/auth/second-factor';

import type { ChangePasswordFormControls } from './use-change-password-form';

const codeOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : null;

// Asks for the current password first, so an unlocked screen is not enough to take over
// the account.
export function ChangePasswordCard({
  form,
  email,
}: {
  form: ChangePasswordFormControls;
  email: string;
}) {
  const { auth, session } = useAuth();
  const { ref: captchaRef, withToken } = useCaptcha();
  // An account made with Google has no password, so it cannot pass the check below; the reset
  // email sets a first one. Supabase does not say whether one was set since, so the offer stays.
  const madeWithGoogle = !(session?.user.app_metadata.providers ?? ['email']).includes('email');
  const withCode = hasSecondFactor(session);
  const navigate = useNavigate();
  const currentHref = useLocation({ select: (location) => location.href });
  const [linkState, setLinkState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword, code }) => {
    try {
      await withToken((token) =>
        auth.changePassword(email, currentPassword, newPassword, token, withCode ? code : undefined)
      );
      form.reset();
      toast.success('Parola a fost schimbată.');
    } catch (cause) {
      if (cause instanceof SecondFactorError) {
        if (await auth.needsSecondFactor()) {
          toast.error('Parola nu a fost schimbată. Introdu codul ca să continui.');
          await navigate({
            to: '/verificare-cod',
            search: { redirect: currentHref },
            state: { codeFailure: cause.result },
            replace: true,
            ignoreBlocker: true,
          });
        } else {
          form.setValue('code', '');
          form.setError(
            'code',
            { message: codeFailureMessages[cause.result] },
            { shouldFocus: true }
          );
        }
      } else if (codeOf(cause) === 'invalid_credentials') {
        form.setError('currentPassword', { message: 'Parola curentă nu este corectă.' });
      } else {
        form.setError('newPassword', { message: newPasswordErrorMessage(cause) });
      }
    }
  });

  async function sendSetPasswordLink() {
    setLinkState('sending');
    try {
      await withToken((token) => auth.requestPasswordReset(email, token));
      setLinkState('sent');
    } catch {
      setLinkState('idle');
      toast.error('Nu am putut trimite linkul. Încearcă din nou.');
    }
  }

  return (
    <SectionCard title="Parolă" data-testid="change-password-card">
      {madeWithGoogle && (
        <Notice variant="info" data-testid="set-password-notice">
          <p>
            Te-ai înregistrat cu Google. Dacă nu ți-ai setat încă o parolă, îți trimitem un link pe
            email pentru a o seta și te vei putea autentifica și cu parola.
          </p>
          {linkState === 'sent' ? (
            <p className="mt-2 font-medium" data-testid="set-password-sent">
              Ți-am trimis linkul la {email}. Este valabil o oră.
            </p>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              data-testid="set-password-send"
              disabled={linkState === 'sending'}
              onClick={() => void sendSetPasswordLink()}
            >
              {linkState === 'sending' ? 'Se trimite…' : 'Trimite linkul'}
            </Button>
          )}
        </Notice>
      )}
      <form
        ref={formRef}
        onSubmit={(event) => void onSubmit(event)}
        aria-busy={isSubmitting}
        noValidate
        className="grid gap-5"
      >
        {/* Lets a password manager tie the new password to the right account. */}
        <input type="text" autoComplete="username" value={email} readOnly hidden />
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-6">
          <Field
            id="current-password"
            label="Parola curentă"
            mark="required"
            error={errors.currentPassword}
          >
            <PasswordInput
              id="current-password"
              required
              data-testid="current-password"
              autoComplete="current-password"
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.currentPassword)}
              aria-describedby={errors.currentPassword ? 'current-password-error' : undefined}
              {...form.register('currentPassword')}
            />
          </Field>
          <Field
            id="new-password"
            label="Parola nouă"
            mark="required"
            hint={`${newPasswordHint} Celelalte dispozitive vor fi deconectate.`}
            error={errors.newPassword}
          >
            <PasswordInput
              id="new-password"
              required
              data-testid="new-password"
              autoComplete="new-password"
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={errors.newPassword ? 'new-password-error' : 'new-password-hint'}
              {...form.register('newPassword')}
            />
          </Field>
          {withCode && (
            <Field
              id="change-password-code"
              label="Cod din aplicația de autentificare"
              mark="required"
              error={errors.code}
            >
              <Input
                id="change-password-code"
                required
                data-testid="change-password-code"
                className="font-mono tracking-[0.3em] tabular-nums"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? 'change-password-code-error' : undefined}
                {...form.register('code', {
                  setValueAs: (value: string) => value.replace(/\D/g, ''),
                })}
              />
            </Field>
          )}
        </div>
        <div ref={captchaRef} />
        <div>
          <Button
            type="submit"
            variant="secondary"
            data-testid="change-password-save"
            disabled={isSubmitting}
            className="max-sm:w-full"
          >
            {isSubmitting ? 'Se schimbă…' : 'Schimbă parola'}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
