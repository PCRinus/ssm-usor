import { zodResolver } from '@hookform/resolvers/zod';
import { normalizeRecoveryCode, twoFactorErrorReasons } from '@ssm-usor/contracts';
import { Input } from '@ssm-usor/ui/components/input';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { recoverTwoFactor } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';

import { useAuth } from './auth-context';
import { codeFailureMessages, codeSchema, type CodeValues } from './second-factor';

export function SecondFactorPage({ continueTo }: { continueTo: string }) {
  const { auth } = useAuth();
  const { request } = useApi();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);

  const form = useForm<CodeValues>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting } = form.formState;
  const failedElsewhere = useRouterState({ select: (state) => state.location.state.codeFailure });
  const { setError } = form;
  useEffect(() => {
    if (failedElsewhere) setError('code', { message: codeFailureMessages[failedElsewhere] });
  }, [failedElsewhere, setError]);

  const onSubmit = form.handleSubmit(async ({ code }) => {
    const result = await auth.verifySecondFactor(code);
    if (result !== 'verified') {
      form.reset({ code: '' });
      form.setError('code', { message: codeFailureMessages[result] }, { shouldFocus: true });
      return;
    }
    await navigate({ href: continueTo, replace: true });
  });

  async function onRecoverySubmit(event: React.FormEvent) {
    event.preventDefault();
    if (recovering) return;
    const normalized = normalizeRecoveryCode(recoveryCode);
    if (!/^[A-Z2-9]{10}$/.test(normalized)) {
      setRecoveryError(
        'Introdu un cod de recuperare valid de 10 caractere (de forma XXXXX-XXXXX).'
      );
      return;
    }
    setRecovering(true);
    setRecoveryError(null);
    try {
      await recoverTwoFactor({ code: normalized }, request);
      const refreshed = await auth.refreshAfterRecovery();
      if (!refreshed) {
        setRecoveryError(
          'Autentificarea în doi pași a fost oprită, dar sesiunea nu s-a actualizat. Reîncarcă pagina sau autentifică-te din nou.'
        );
        return;
      }
      toast.success(
        'Autentificarea în doi pași a fost oprită cu codul de recuperare. Poți configura o aplicație nouă în Securitate.'
      );
      if (continueTo.startsWith('/resetare-parola')) {
        await navigate({ href: continueTo, replace: true });
      } else {
        await navigate({ to: '/dashboard', search: { setari: 'securitate' }, replace: true });
      }
    } catch (cause) {
      const reason = apiErrorReason(cause);
      if (reason === twoFactorErrorReasons.mfaNotEnrolled) {
        await auth.refreshAfterRecovery();
        await navigate({ href: continueTo, replace: true });
        return;
      }
      if (reason === twoFactorErrorReasons.recoveryRateLimited) {
        setRecoveryError('Prea multe încercări. Așteaptă câteva minute și încearcă din nou.');
      } else if (reason === twoFactorErrorReasons.invalidRecoveryCode) {
        setRecoveryError('Codul de recuperare nu este valid sau a fost folosit deja.');
      } else {
        setRecoveryError(
          'Nu am putut verifica codul de recuperare. Verifică conexiunea și încearcă din nou.'
        );
      }
    } finally {
      setRecovering(false);
    }
  }

  async function signInWithAnotherAccount() {
    await auth.signOut().catch(() => undefined);
    await navigate({ to: '/autentificare', replace: true });
  }

  if (mode === 'recovery') {
    return (
      <PublicFrame
        testId="second-factor-recovery-page"
        title="Folosește un cod de recuperare"
        description="Introdu unul dintre codurile de recuperare salvate când ai activat autentificarea în doi pași. Autentificarea în doi pași va fi oprită, apoi poți configura o aplicație nouă."
      >
        <form
          className="grid gap-5"
          aria-busy={recovering}
          noValidate
          onSubmit={(event) => void onRecoverySubmit(event)}
        >
          <Field
            id="recovery-code-input"
            label="Cod de recuperare"
            error={recoveryError ? { type: 'validate', message: recoveryError } : undefined}
          >
            <Input
              id="recovery-code-input"
              data-testid="recovery-code-input"
              className="h-12 text-center font-mono text-lg tracking-[0.2em] uppercase"
              type="text"
              autoComplete="off"
              placeholder="XXXXX-XXXXX"
              maxLength={15}
              autoFocus
              disabled={recovering}
              aria-invalid={Boolean(recoveryError)}
              aria-describedby={recoveryError ? 'recovery-code-input-error' : undefined}
              value={recoveryCode}
              onChange={(event) => {
                setRecoveryCode(event.target.value);
                if (recoveryError) setRecoveryError(null);
              }}
            />
          </Field>
          <PublicFrameAction data-testid="recovery-code-submit" type="submit" disabled={recovering}>
            {recovering ? 'Se verifică…' : 'Continuă'}
          </PublicFrameAction>
          <div className="flex flex-col items-center gap-2 text-sm">
            <button
              type="button"
              data-testid="second-factor-back-to-totp"
              className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
              onClick={() => {
                setMode('totp');
                setRecoveryError(null);
              }}
            >
              Înapoi la codul din aplicație
            </button>
            <button
              type="button"
              data-testid="second-factor-other-account"
              className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
              onClick={() => void signInWithAnotherAccount()}
            >
              Intră cu alt cont
            </button>
          </div>
          <p
            data-testid="recovery-support-help"
            className="rounded-lg bg-secondary/60 px-3.5 py-3 text-center text-xs leading-relaxed text-muted-foreground"
          >
            Nu mai ai nici codurile de recuperare? Scrie-ne de pe adresa contului tău la{' '}
            <a href="mailto:contact@ssmusor.ro" className="font-medium text-foreground underline">
              contact@ssmusor.ro
            </a>{' '}
            și te ajutăm să recuperezi accesul după verificarea identității.
          </p>
        </form>
      </PublicFrame>
    );
  }

  return (
    <PublicFrame
      testId="second-factor-page"
      title="Introdu codul"
      description="Contul tău cere și un cod la autentificare. Deschide aplicația de autentificare și introdu codul pe care îl arată pentru SSM Ușor."
    >
      <form
        ref={formRef}
        className="grid gap-5"
        aria-busy={isSubmitting}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <Field
          id="second-factor-code"
          label="Cod din aplicația de autentificare"
          error={errors.code}
        >
          <Input
            id="second-factor-code"
            data-testid="second-factor-code"
            className="h-12 text-center font-mono text-xl tracking-[0.4em] tabular-nums"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.code)}
            aria-describedby={errors.code ? 'second-factor-code-error' : undefined}
            {...form.register('code', {
              setValueAs: (value: string) => value.replace(/\D/g, ''),
            })}
          />
        </Field>
        <PublicFrameAction data-testid="second-factor-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Se verifică…' : 'Continuă'}
        </PublicFrameAction>
        <div className="flex flex-col items-center gap-2 text-sm">
          <button
            type="button"
            data-testid="second-factor-use-recovery"
            className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setMode('recovery');
              setRecoveryCode('');
              setRecoveryError(null);
            }}
          >
            Folosește un cod de recuperare
          </button>
          <button
            type="button"
            data-testid="second-factor-other-account"
            className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => void signInWithAnotherAccount()}
          >
            Intră cu alt cont
          </button>
        </div>
      </form>
    </PublicFrame>
  );
}
