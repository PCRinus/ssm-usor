import { zodResolver } from '@hookform/resolvers/zod';
import { useCaptcha } from '@ssm-usor/spa-runtime/captcha';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { PublicFrame, PublicFrameAction, PublicFrameLink } from '@/app/public-frame';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useAuth } from '@/features/auth/auth-context';
import { forgotPasswordErrorMessage } from '@/features/auth/auth-errors';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/features/auth/password-schema';

export const Route = createFileRoute('/parola-uitata')({
  staticData: { title: 'Recuperare parolă' },
  // Someone signed in changes their password from their settings.
  beforeLoad: async ({ context: { auth } }) => {
    await auth.ready;
    if (auth.getSnapshot().session) {
      throw redirect({ to: '/dashboard', search: { setari: 'securitate' }, replace: true });
    }
  },
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const { auth } = useAuth();
  const { ref: captchaRef, withToken } = useCaptcha();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    try {
      await withToken((token) => auth.requestPasswordReset(email, token));
      setSentTo(email);
    } catch (cause) {
      form.setError('root.auth', { message: forgotPasswordErrorMessage(cause) });
    }
  });

  if (sentTo) {
    // The same words whether or not the address has an account, so the page cannot be
    // used to find out who does.
    return (
      <PublicFrame
        testId="forgot-password-sent"
        title="Verifică-ți emailul"
        description={
          <>
            Dacă există un cont cu adresa <strong className="text-foreground">{sentTo}</strong>, am
            trimis acolo un link pentru alegerea unei parole noi. Linkul este valabil o oră.
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          Nu a ajuns? Verifică folderul Spam sau încearcă din nou peste un minut.
        </p>
        <PublicFrameLink to="/autentificare">Înapoi la autentificare</PublicFrameLink>
      </PublicFrame>
    );
  }

  return (
    <PublicFrame
      testId="forgot-password-page"
      title="Ai uitat parola?"
      description="Scrie adresa de email a contului și îți trimitem un link pentru alegerea unei parole noi."
    >
      <form
        ref={formRef}
        className="grid gap-5"
        aria-busy={isSubmitting}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <Field id="forgot-email" label="Adresă de email" error={errors.email}>
          <Input
            id="forgot-email"
            data-testid="forgot-email"
            required
            className="h-11"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            placeholder="nume@companie.ro"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'forgot-email-error' : undefined}
            {...form.register('email')}
          />
        </Field>
        <div ref={captchaRef} />
        {errors.root?.auth && (
          <Notice variant="destructive" data-testid="forgot-error">
            {errors.root.auth.message}
          </Notice>
        )}
        <PublicFrameAction data-testid="forgot-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Se trimite…' : 'Trimite linkul de resetare'}
        </PublicFrameAction>
        <PublicFrameLink to="/autentificare">Înapoi la autentificare</PublicFrameLink>
      </form>
    </PublicFrame>
  );
}
