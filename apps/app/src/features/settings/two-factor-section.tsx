import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Switch } from '@ssm-usor/ui/components/switch';
import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Field } from '@/components/form-field';
import { SectionCard } from '@/components/section-card';
import { useAuth } from '@/features/auth/auth-context';
import { isPlatformAdmin } from '@/features/impersonation/platform-admin';
import { formatRoDateOf } from '@/lib/dates';

import type { TwoFactorControls } from './use-two-factor';

function formatSecret(secret: string) {
  return secret.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

export function TwoFactorSection({ state }: { state: TwoFactorControls }) {
  const { session } = useAuth();
  const id = useId();
  const { activeFactor, setup } = state;
  const enabled = Boolean(activeFactor);
  const setupOpen = setup.kind !== 'idle';
  const configuredDate = activeFactor?.created_at ? formatRoDateOf(activeFactor.created_at) : '';
  const platformAdmin = isPlatformAdmin(session);

  return (
    <>
      <SectionCard
        data-testid="settings-two-factor"
        title="Autentificare în doi pași"
        help="organizatie.autentificare-doi-pasi"
        className="overflow-hidden py-0 *:data-[slot=card-content]:gap-0 *:data-[slot=card-content]:px-0"
      >
        <div className="divide-y divide-row-rule">
          <div className="flex items-start justify-between gap-x-6 gap-y-3 p-4 sm:px-6 sm:py-5">
            <div className="grid gap-1 text-sm">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span id={`${id}-label`} className="font-medium">
                  Cod din aplicația de autentificare
                </span>
                {enabled && (
                  <span
                    data-testid="two-factor-active-status"
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-success-foreground"
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    Activă
                  </span>
                )}
                {!enabled && setupOpen && setup.kind !== 'refresh-failed' && (
                  <span
                    data-testid="two-factor-pending-status"
                    className="text-[13px] font-medium text-warning-foreground"
                  >
                    În curs de configurare
                  </span>
                )}
              </div>
              <p id={`${id}-about`} className="max-w-xl text-muted-foreground">
                {setupOpen
                  ? enabled
                    ? 'Aplicația actuală rămâne activă până confirmi codul din noua aplicație.'
                    : 'Finalizează pașii de mai jos pentru a activa codul la autentificare.'
                  : enabled
                    ? `${configuredDate ? `Configurată la ${configuredDate}. ` : ''}Contul cere un cod de 6 cifre la autentificare și la schimbarea parolei.`
                    : 'La fiecare autentificare, pe lângă parolă, introduci un cod de 6 cifre generat de managerul tău de parole (1Password, Bitwarden, Apple Passwords) sau de o aplicație de autentificare (Google Authenticator, Authy).'}
              </p>
            </div>
            <Switch
              data-testid="two-factor-switch"
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-about`}
              checked={enabled}
              disabled={setupOpen || state.disabling}
              onCheckedChange={(next) => {
                if (next) void state.startEnrolment();
                else state.openDisable();
              }}
            />
          </div>

          {setup.kind === 'reauth' && <ReauthPanel state={state} />}

          {setup.kind === 'starting' && (
            <div className="p-4 sm:px-6 sm:py-5">
              <p
                role="status"
                data-testid="two-factor-starting"
                className="text-sm text-muted-foreground"
              >
                Se pregătește configurarea…
              </p>
            </div>
          )}

          {setup.kind === 'failed' && (
            <div className="grid gap-3 p-4 sm:px-6 sm:py-5">
              <Notice variant="destructive" data-testid="two-factor-start-error">
                Nu am putut porni configurarea. Verifică conexiunea și încearcă din nou.
              </Notice>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="max-sm:w-full"
                  onClick={() =>
                    void state.startEnrolment(
                      setup.replacingFactorId
                        ? { replacingFactorId: setup.replacingFactorId }
                        : undefined
                    )
                  }
                >
                  Încearcă din nou
                </Button>
                <Button
                  type="button"
                  variant="bordered"
                  className="max-sm:w-full"
                  onClick={state.cancelEnrolment}
                >
                  Renunță
                </Button>
              </div>
            </div>
          )}

          {setup.kind === 'enrolling' && <EnrolmentPanel state={state} />}

          {setup.kind === 'cleanup-failed' && (
            <div className="grid gap-3 p-4 sm:px-6 sm:py-5">
              <Notice variant="destructive" data-testid="two-factor-cleanup-error">
                Noua aplicație este activă, dar aplicația veche nu a putut fi eliminată. Păstrează
                ambele aplicații până finalizezi eliminarea.
              </Notice>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  data-testid="two-factor-retry-cleanup"
                  disabled={state.retrying}
                  className="max-sm:w-full"
                  onClick={() => void state.retryCleanup()}
                >
                  {state.retrying ? 'Se elimină…' : 'Elimină aplicația veche'}
                </Button>
              </div>
            </div>
          )}

          {setup.kind === 'refresh-failed' && (
            <div className="grid gap-3 p-4 sm:px-6 sm:py-5">
              <Notice variant="destructive" data-testid="two-factor-refresh-error">
                Nu am putut confirma starea actualizată a autentificării în doi pași.
                Reîmprospătează pentru a verifica.
              </Notice>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="two-factor-retry-refresh"
                  disabled={state.retrying}
                  className="max-sm:w-full"
                  onClick={() => void state.retryRefresh()}
                >
                  {state.retrying ? 'Se reîmprospătează…' : 'Reîmprospătează'}
                </Button>
              </div>
            </div>
          )}

          {enabled && !setupOpen && state.recoveryCodes && <RecoveryCodesPanel state={state} />}

          {enabled && !setupOpen && !state.recoveryCodes && (
            <div
              data-testid="two-factor-recovery-row"
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3.5"
            >
              <div className="grid gap-0.5 text-sm">
                <span className="font-medium">Coduri de recuperare</span>
                <p className="text-muted-foreground">
                  {state.recoveryStatusLoading
                    ? 'Se încarcă…'
                    : (state.recoveryStatus?.remaining ?? 0) > 0
                      ? `${state.recoveryStatus!.remaining} ${state.recoveryStatus!.remaining === 1 ? 'cod nefolosit' : 'coduri nefolosite'} — îți permit să intri în cont dacă pierzi telefonul.`
                      : 'Generează coduri de rezervă pentru cazul în care pierzi accesul la aplicația de autentificare.'}
                </p>
                {state.codesError && (
                  <p role="alert" className="text-sm text-destructive">
                    {state.codesError}
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="two-factor-generate-codes"
                disabled={state.generatingCodes}
                className="shrink-0 max-sm:w-full"
                onClick={state.requestRegenerateCodes}
              >
                {state.generatingCodes
                  ? 'Se generează…'
                  : (state.recoveryStatus?.remaining ?? 0) > 0
                    ? 'Generează coduri noi'
                    : 'Generează coduri'}
              </Button>
            </div>
          )}

          {enabled && !setupOpen && (
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3.5">
              <p className="text-sm text-muted-foreground">
                Schimbi telefonul sau managerul de parole?
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="two-factor-reconfigure"
                className="max-sm:w-full"
                onClick={state.beginReconfigure}
              >
                Configurează altă aplicație
              </Button>
            </div>
          )}
        </div>
      </SectionCard>

      <DisableTwoFactorDialog state={state} platformAdmin={platformAdmin} />

      <ConfirmDialog
        open={state.regenerateConfirmOpen}
        onClose={() => state.setRegenerateConfirmOpen(false)}
        testId="two-factor-regenerate-codes"
        title="Generezi coduri de recuperare noi?"
        confirmLabel="Generează coduri noi"
        pendingLabel="Se generează…"
        cancelLabel="Renunță"
        destructive={false}
        busy={state.generatingCodes}
        onConfirm={() => state.confirmRegenerateCodes()}
      >
        Codurile de recuperare anterioare nu vor mai funcționa. Vei primi un set nou de 10 coduri de
        unică folosință.
      </ConfirmDialog>
    </>
  );
}

function RecoveryCodesPanel({ state }: { state: TwoFactorControls }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!state.recoveryCodes) return null;
  const codes = state.recoveryCodes;

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked outside secure contexts; codes stay selectable.
    }
  }

  function downloadTxt() {
    const content = [
      'Coduri de recuperare SSM Ușor',
      'Fiecare cod poate fi folosit o singură dată dacă pierzi accesul la aplicația de autentificare.',
      '',
      ...codes,
      '',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'coduri-recuperare-ssm-usor.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div data-testid="two-factor-recovery-codes" className="grid gap-4 p-4 sm:p-6">
      <div className="grid gap-1 text-sm">
        <span className="font-medium">Salvează codurile de recuperare</span>
        <p className="max-w-xl text-muted-foreground">
          Aceste coduri sunt afișate o singură dată. Păstrează-le într-un manager de parole sau
          într-un loc sigur — dacă pierzi telefonul, poți folosi unul dintre ele ca să intri din nou
          în cont.
        </p>
      </div>

      <ul
        data-no-replay=""
        className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border bg-secondary/50 p-4 font-mono text-sm tracking-wider tabular-nums"
      >
        {codes.map((item) => (
          <li key={item} data-testid="recovery-code-item" className="select-all" {...replayMask}>
            {item}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="button"
          variant="bordered"
          size="sm"
          data-testid="two-factor-copy-codes"
          className="max-sm:w-full"
          onClick={() => void copyAll()}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copiate' : 'Copiază codurile'}
        </Button>
        <Button
          type="button"
          variant="bordered"
          size="sm"
          data-testid="two-factor-download-codes"
          className="max-sm:w-full"
          onClick={downloadTxt}
        >
          <Download aria-hidden="true" />
          Descarcă (.txt)
        </Button>
        <Button
          type="button"
          size="sm"
          data-testid="two-factor-dismiss-codes"
          className="sm:ml-auto max-sm:w-full"
          onClick={state.dismissRecoveryCodes}
        >
          Am salvat codurile
        </Button>
      </div>
    </div>
  );
}

function ReauthPanel({ state }: { state: TwoFactorControls }) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await state.submitReauth();
    if (!ok) inputRef.current?.focus();
  }

  return (
    <form
      data-testid="two-factor-reauth"
      className="grid gap-4 p-4 sm:p-6"
      aria-busy={state.reauthing}
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
        Înainte să configurezi o aplicație nouă, confirmă cu codul curent din aplicația de
        autentificare existentă.
      </p>
      <Field
        id="two-factor-reauth-code"
        label="Cod curent din aplicația de autentificare"
        error={state.reauthError ? { type: 'validate', message: state.reauthError } : undefined}
      >
        <Input
          ref={inputRef}
          id="two-factor-reauth-code"
          data-testid="two-factor-reauth-code"
          className="w-full font-mono text-lg tracking-[0.25em] tabular-nums max-sm:text-center sm:w-48"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          autoFocus
          disabled={state.reauthing}
          aria-invalid={Boolean(state.reauthError)}
          aria-describedby={state.reauthError ? 'two-factor-reauth-code-error' : undefined}
          value={state.reauthCode}
          onChange={(event) => state.setReauthCode(event.target.value)}
        />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          type="submit"
          data-testid="two-factor-reauth-submit"
          disabled={state.reauthing}
          className="max-sm:w-full"
        >
          {state.reauthing ? 'Se verifică…' : 'Continuă'}
        </Button>
        <Button
          type="button"
          variant="bordered"
          data-testid="two-factor-reauth-cancel"
          disabled={state.reauthing}
          className="max-sm:w-full"
          onClick={state.cancelEnrolment}
        >
          Renunță
        </Button>
      </div>
    </form>
  );
}

function EnrolmentPanel({ state }: { state: TwoFactorControls }) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (state.setup.kind !== 'enrolling') return null;
  const { enrolment, replacing, factorMissing } = state.setup;

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(enrolment.secret);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked outside secure contexts; the key remains selectable.
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await state.submitEnrolment();
    if (!ok) inputRef.current?.focus();
  }

  return (
    <div
      data-testid="two-factor-setup"
      className="flex flex-col items-center gap-5 p-4 sm:flex-row sm:items-start sm:gap-7 sm:p-6"
    >
      {/* Keep the TOTP QR code out of session recordings. */}
      <div className="flex w-40 shrink-0 flex-col items-center gap-2.5" data-no-replay="">
        <div className="flex size-40 items-center justify-center rounded-lg border bg-card p-3">
          <img
            src={enrolment.qrCode}
            alt="Cod QR pentru aplicația de autentificare"
            data-testid="two-factor-qr"
            className="size-full object-contain"
          />
        </div>
        <span className="text-center text-xs text-muted-foreground">Scanează cu aplicația</span>
      </div>

      <form
        className="grid min-w-0 flex-1 gap-5 self-stretch"
        aria-busy={state.verifying}
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="grid gap-2">
          <p className="text-sm leading-relaxed">
            1. Scanează codul QR din managerul tău de parole sau aplicația de autentificare, ori
            introdu cheia manual:
          </p>
          <div className="flex items-center justify-between gap-2 rounded-md bg-secondary px-3 py-2">
            <code
              data-testid="two-factor-secret"
              className="min-w-0 font-mono text-xs font-medium tracking-wider break-all select-all sm:text-sm"
              {...replayMask}
            >
              {formatSecret(enrolment.secret)}
            </code>
            <Button
              type="button"
              variant="bordered"
              size="sm"
              data-testid="two-factor-copy-secret"
              className="shrink-0"
              onClick={() => void copySecret()}
            >
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? 'Copiat' : 'Copiază'}
            </Button>
          </div>
        </div>

        <Field
          id="two-factor-setup-code"
          label="2. Introdu codul de 6 cifre afișat pentru SSM Ușor:"
          error={state.codeError ? { type: 'validate', message: state.codeError } : undefined}
        >
          <Input
            ref={inputRef}
            id="two-factor-setup-code"
            data-testid="two-factor-setup-code"
            className="w-full font-mono text-lg tracking-[0.25em] tabular-nums max-sm:text-center sm:w-48"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            disabled={state.verifying}
            aria-invalid={Boolean(state.codeError)}
            aria-describedby={state.codeError ? 'two-factor-setup-code-error' : undefined}
            value={state.code}
            onChange={(event) => state.setCode(event.target.value)}
          />
        </Field>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {factorMissing ? (
            <Button
              type="button"
              data-testid="two-factor-restart-setup"
              className="max-sm:w-full"
              onClick={() => (replacing ? state.beginReconfigure() : void state.startEnrolment())}
            >
              Pornește configurarea din nou
            </Button>
          ) : (
            <Button
              type="submit"
              data-testid="two-factor-verify-submit"
              disabled={state.verifying}
              className="max-sm:w-full"
            >
              {state.verifying
                ? 'Se verifică…'
                : replacing
                  ? 'Confirmă noua aplicație'
                  : 'Verifică și activează'}
            </Button>
          )}
          <Button
            type="button"
            variant="bordered"
            data-testid="two-factor-setup-cancel"
            disabled={state.verifying}
            className="max-sm:w-full"
            onClick={state.cancelEnrolment}
          >
            Renunță
          </Button>
        </div>
      </form>
    </div>
  );
}

function DisableTwoFactorDialog({
  state,
  platformAdmin,
}: {
  state: TwoFactorControls;
  platformAdmin: boolean;
}) {
  return (
    <Dialog open={state.disableOpen} onOpenChange={(next) => !next && state.closeDisable()}>
      <DialogContent data-testid="two-factor-disable-dialog" className="sm:max-w-md">
        <form
          className="grid gap-5"
          aria-busy={state.disabling}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void state.submitDisable();
          }}
        >
          <DialogHeader>
            <DialogTitle>Oprești autentificarea în doi pași?</DialogTitle>
            <DialogDescription>
              La autentificare nu ți se va mai cere codul din aplicația de autentificare. Introdu
              codul curent ca să confirmi.
              {platformAdmin &&
                ' Contul tău are acces în zona de administrare, care îți va cere să configurezi din nou autentificarea în doi pași.'}
            </DialogDescription>
          </DialogHeader>

          <Field
            id="two-factor-disable-code"
            label="Cod din aplicația de autentificare"
            error={
              state.disableError ? { type: 'validate', message: state.disableError } : undefined
            }
          >
            <Input
              id="two-factor-disable-code"
              data-testid="two-factor-disable-code"
              className="font-mono text-lg tracking-[0.25em] tabular-nums"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              autoFocus
              disabled={state.disabling}
              aria-invalid={Boolean(state.disableError)}
              aria-describedby={state.disableError ? 'two-factor-disable-code-error' : undefined}
              value={state.disableCode}
              onChange={(event) => state.setDisableCode(event.target.value)}
            />
          </Field>

          <DialogFooter>
            <Button
              type="button"
              variant="bordered"
              disabled={state.disabling}
              onClick={state.closeDisable}
            >
              Renunță
            </Button>
            <Button
              type="submit"
              variant="destructive-soft"
              data-testid="two-factor-disable-confirm"
              disabled={state.disabling}
            >
              {state.disabling ? 'Se oprește…' : 'Oprește autentificarea'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
