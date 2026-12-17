import {
  formatCount,
  importCredits,
  type ImportKind,
  importStartCredits,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useRouter } from '@tanstack/react-router';
import {
  ArrowLeft,
  ChevronDown,
  FileText,
  FileUp,
  Flame,
  HardHat,
  Images,
  ScanText,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { stepsBackToOpener } from '@/app/opener';
import { TitleWithBack } from '@/components/back-link';
import { HelpLink } from '@/components/help-link';

import {
  CreditsLine,
  CreditsShortNotice,
  GiftHint,
  NoCreditsFooter,
  NoCreditsNotices,
} from './credits-notices';
import { creditsLabel, usesSentence } from './import-credits';
import { filesLabel, pagesLabel, photosLabel } from './import-format';
import { UploadProgress } from './upload-parts';
import type { useUploadForm } from './use-upload-form';

type UploadForm = ReturnType<typeof useUploadForm>;
type Reading = { photos: number; pdfPages: number; pdfs: number };

const { clientReading, ownInstructions, riskEvaluations, perPage } = importCredits;
const libraries = ownInstructions.ssm + ownInstructions.su + riskEvaluations;

function estimate(kind: ImportKind, reading: Reading, empty: boolean) {
  const start = importStartCredits(kind, reading);
  if (kind === 'employees') return empty ? '1 credit pe pagină' : creditsLabel(start);
  if (empty || reading.pdfs) return `De la ${creditsLabel(start)}`;
  return `${formatCount(start)}–${creditsLabel(start + libraries)}`;
}

function Charge({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="flex items-center gap-2.5 text-sm [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <span className="flex-1">{label}</span>
      <b className="font-semibold tabular-nums">
        {typeof value === 'number' ? formatCount(value) : value}
      </b>
    </div>
  );
}

function UploadCost({
  kind,
  reading,
  form,
  cost,
}: {
  kind: ImportKind;
  reading: Reading;
  form: UploadForm;
  cost: string;
}) {
  const { balance, refusal, totals } = form;
  const client = kind === 'client';
  const empty = totals.count === 0;
  const remaining =
    balance && !balance.serverDecides && !refusal
      ? balance.available - importStartCredits(kind, reading)
      : null;
  return (
    <section className="grid min-w-0 gap-3 @4xl:gap-3.5" aria-labelledby="credits-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold" id="credits-heading">
          Credite AI
        </h2>
        {balance && !balance.serverDecides && (
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {formatCount(refusal?.kind === 'short' ? refusal.available : balance.available)}{' '}
            disponibile
          </span>
        )}
      </div>
      <div className="divide-y divide-row-rule rounded-lg border bg-card text-sm">
        <div className="flex gap-3 p-4 @4xl:p-5">
          <ScanText className="mt-0.5 size-5 shrink-0 @4xl:hidden" aria-hidden="true" />
          <div>
            <p className="font-medium tabular-nums @4xl:text-[23px] @4xl:font-semibold @4xl:tracking-tight">
              {!empty && !reading.pdfs ? (
                <>
                  <span className="@4xl:hidden">
                    {creditsLabel(importStartCredits(kind, reading))} pentru{' '}
                    {client ? 'documente' : photosLabel(reading.photos)}
                  </span>
                  <span className="hidden @4xl:inline">{cost}</span>
                </>
              ) : (
                cost
              )}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {client
                ? empty
                  ? 'Încă un credit pentru fiecare fotografie sau pagină scanată.'
                  : reading.pdfs
                    ? 'Adăugăm un credit pentru fiecare pagină scanată din PDF-uri.'
                    : reading.photos
                      ? 'Fotografiile sunt incluse în estimare.'
                      : 'Ai ales doar fișiere Word.'
                : !empty && remaining !== null && remaining >= 0
                  ? `După citire îți rămân ${creditsLabel(remaining)}.`
                  : 'O fotografie sau o pagină PDF folosește un credit.'}
            </p>
          </div>
        </div>
        {client ? (
          <>
            <div className="hidden gap-3 px-5 py-4 @4xl:grid">
              <Charge
                icon={<FileText aria-hidden="true" />}
                label="Citirea documentelor"
                value={clientReading}
              />
              {reading.photos > 0 && (
                <Charge
                  icon={<Images aria-hidden="true" />}
                  label={photosLabel(reading.photos)}
                  value={reading.photos * perPage}
                />
              )}
            </div>
            <div className="grid gap-3 p-4 @4xl:px-5">
              <div className="@4xl:hidden">
                <p className="font-medium">Până la {formatCount(libraries)} de credite în plus</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Doar dacă găsim instrucțiuni SSM ({ownInstructions.ssm}), SU ({ownInstructions.su}
                  ) sau evaluări de risc ({riskEvaluations}).
                </p>
              </div>
              <div className="hidden gap-4 @4xl:grid">
                <p className="text-[13px] text-muted-foreground">Doar dacă le găsim în documente</p>
                <Charge
                  icon={<HardHat aria-hidden="true" />}
                  label="Instrucțiuni proprii SSM"
                  value={ownInstructions.ssm}
                />
                <Charge
                  icon={<Flame aria-hidden="true" />}
                  label="Instrucțiuni proprii SU"
                  value={ownInstructions.su}
                />
                <Charge
                  icon={<ShieldCheck aria-hidden="true" />}
                  label="Evaluări de risc"
                  value={riskEvaluations}
                />
              </div>
            </div>
          </>
        ) : (
          !empty && (
            <div className="hidden px-5 py-4 @4xl:block">
              <Charge
                icon={<Images aria-hidden="true" />}
                label="Fiecare fotografie sau pagină PDF"
                value={creditsLabel(perPage)}
              />
            </div>
          )
        )}
        <details className="group px-4 py-3 @4xl:px-5" open={balance?.usage.extrasOn || !!refusal}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-medium">
            Detalii despre credite{' '}
            <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <CreditsLine
            className="mt-2"
            uses={usesSentence(kind, reading)}
            balance={balance}
            short={!!refusal}
          />
          {client && !refusal && balance?.trial && (
            <div className="mt-2">
              <GiftHint balance={balance} />
            </div>
          )}
        </details>
      </div>
    </section>
  );
}

export function UploadPage({
  kind,
  clientId,
  title,
  subtitle,
  form,
  reading,
  children,
  note,
}: {
  kind: ImportKind;
  clientId?: string;
  title: string;
  subtitle: ReactNode;
  form: UploadForm;
  reading: Reading;
  children: ReactNode;
  note: ReactNode;
}) {
  const router = useRouter();
  const { busy, refusal, balance, isOwner, totals } = form;
  const client = kind === 'client';
  const empty = totals.count === 0;
  const cost = estimate(kind, reading, empty);
  const count = client
    ? filesLabel(totals.count)
    : reading.pdfs
      ? pagesLabel(totals.pages)
      : photosLabel(totals.count);
  function leave() {
    form.abandon();
    const steps = stepsBackToOpener(router.state.location.state);
    if (steps !== null) router.history.go(steps);
    else if (clientId)
      void router.navigate({
        to: client ? '/clienti/$clientId' : '/clienti/$clientId/angajati',
        params: { clientId },
        replace: true,
      });
    else void router.navigate({ to: '/clienti', replace: true });
  }
  return (
    <form
      data-testid={client ? 'import-upload-page' : 'employee-upload-page'}
      className="@container grid min-w-0 gap-5 sm:gap-6"
      onSubmit={form.onSubmit}
      aria-busy={busy}
      noValidate
    >
      <TitleWithBack
        line="text-xl"
        back={
          <Button
            type="button"
            className="size-11 bg-primary/10 text-primary hover:bg-primary/20 sm:size-9"
            aria-label="Înapoi"
            data-testid="page-back"
            onClick={leave}
            disabled={busy}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
        }
      >
        <div className="flex items-center gap-1">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <HelpLink topic={client ? 'import.client' : 'import.angajati'} label="Află mai mult" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </TitleWithBack>
      {refusal?.kind === 'none' ? (
        <div className="grid gap-4">
          <NoCreditsNotices kind={kind} balance={balance} />
          <div className="flex flex-wrap justify-end gap-2">
            <NoCreditsFooter isOwner={isOwner} onClose={leave} />
          </div>
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] @4xl:gap-7">
          <section className="grid min-w-0 gap-3.5">
            <h2 className="hidden text-lg font-semibold @4xl:block">
              {client ? 'Documentația clientului' : 'Fișele de instruire'}
            </h2>
            {children}
          </section>
          <div className="contents @4xl:grid @4xl:min-w-0 @4xl:gap-3.5">
            <UploadCost kind={kind} reading={reading} form={form} cost={cost} />
            {note}
            {refusal?.kind === 'short' && (
              <CreditsShortNotice
                kind={kind}
                refusal={refusal}
                balance={balance}
                isOwner={isOwner}
                withPages={reading.pdfs > 0}
              />
            )}
            <div
              className={cn(
                'sticky bottom-0 z-10 -mx-5 grid gap-2 border-t bg-card px-5 py-3 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10 @4xl:static @4xl:m-0 @4xl:border-none @4xl:bg-transparent @4xl:p-0',
                empty && '@4xl:hidden'
              )}
            >
              <UploadProgress
                phase={form.phase}
                onRetry={form.retry}
                onContinue={form.continueWithout}
              />
              {!busy && (
                <p className="flex items-center gap-2 text-[13px] text-muted-foreground @4xl:hidden">
                  <FileUp className="size-4 shrink-0" aria-hidden="true" />
                  {empty ? 'Niciun fișier ales' : `${count} · ${cost}`}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="bordered"
                  className="h-11"
                  disabled={busy}
                  onClick={leave}
                >
                  Renunță
                </Button>
                <Button
                  type="submit"
                  className="h-11 flex-1"
                  data-testid={client ? 'import-upload-submit' : 'employee-upload-submit'}
                  disabled={!form.canSubmit}
                >
                  <Upload aria-hidden="true" className="hidden @4xl:block" />
                  {busy ? 'Se încarcă…' : 'Încarcă și citește'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
