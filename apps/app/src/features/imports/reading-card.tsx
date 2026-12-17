import './reading-card.css';

import type { ImportKind } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Card } from '@ssm-usor/ui/components/card';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Progress } from '@ssm-usor/ui/components/progress';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Check, CircleStop, FileText, ScanLine } from 'lucide-react';
import type { ReactNode } from 'react';

import { TitleWithBack } from '@/components/back-link';

import { ImportActionBar } from './import-action-bar';
import { importTabOf } from './list/import-sections';
import type { ReadingStatus } from './reading-status';

export function ReadingHeader({
  back,
  title,
  onStop,
  children,
}: {
  back: ReactNode;
  title: string;
  onStop: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <TitleWithBack back={back} line="text-xl sm:text-2xl" className="flex-1">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[13px] wrap-anywhere text-muted-foreground">
          {children}
        </div>
      </TitleWithBack>
      <Button
        variant="bordered"
        data-testid="import-abandon"
        onClick={onStop}
        className="max-sm:-mt-2 max-sm:size-11 max-sm:p-0"
      >
        <CircleStop aria-hidden="true" className="size-5 sm:hidden" />
        <span className="max-sm:sr-only">Oprește importul</span>
      </Button>
    </div>
  );
}

type Phase = { label: string; short?: string };

function ReadingSteps({ steps, current }: { steps: readonly Phase[]; current: number }) {
  return (
    <ol
      aria-label="Pașii importului"
      className="flex gap-1 px-2.5 py-4 @2xl:items-center @2xl:gap-2.5 @2xl:px-6 @2xl:py-[22px]"
    >
      {steps.map(({ label, short }, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={label}
            data-testid="import-step"
            data-state={done ? 'done' : active ? 'current' : 'next'}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'relative flex min-w-0 flex-1 flex-col items-center gap-[7px] text-center text-xs leading-tight text-muted-foreground @2xl:flex-row @2xl:text-[13px] @2xl:whitespace-nowrap @2xl:last:flex-none',
              'not-last:after:absolute not-last:after:top-3 not-last:after:left-[calc(50%+17px)] not-last:after:h-px not-last:after:w-[calc(100%-30px)] not-last:after:bg-border @2xl:not-last:after:static @2xl:not-last:after:ml-1 @2xl:not-last:after:flex-1',
              active && 'font-semibold text-foreground'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums',
                done && 'border-success-border bg-success text-success-foreground',
                active &&
                  'border-primary bg-primary text-primary-foreground ring-[3px] ring-success'
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
            </span>
            {short ? (
              <>
                <span className="@2xl:hidden">{short}</span>
                <span className="hidden @2xl:inline">{label}</span>
              </>
            ) : (
              label
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Scanner({ children }: { children?: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="reading-scanner relative isolate aspect-[3/4] w-[62px] shrink-0 -rotate-3 @2xl:w-[101px]"
    >
      <div className="absolute inset-0 overflow-hidden rounded-md border border-folder-border bg-card p-1 shadow-sm">
        {children ?? (
          <div className="h-full p-[10%]">
            <FileText className="h-auto w-1/3" />
            {[1, 2, 3, 4, 5].map((line) => (
              <span
                key={line}
                className="mt-[10%] block h-[4%] rounded-xs bg-border last:w-[57%] nth-last-2:w-[76%]"
              />
            ))}
          </div>
        )}
        <span className="reading-beam absolute inset-x-[3px] top-1/2 h-0.5 bg-success-foreground ring-1 ring-success" />
      </div>
      <span className="absolute -right-3 -bottom-1.5 grid size-[26px] place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground @2xl:size-[34px]">
        <ScanLine className="size-4 @2xl:size-[18px]" />
      </span>
    </div>
  );
}

export function ReadingCard({
  steps,
  current,
  status,
  image,
  children,
  testId,
}: {
  steps: readonly Phase[];
  current: number;
  status: ReadingStatus;
  image?: ReactNode;
  children?: ReactNode;
  testId: string;
}) {
  return (
    <Card
      className="@container gap-0 divide-y divide-row-rule overflow-clip py-0 shadow-none"
      data-testid={testId}
    >
      <ReadingSteps steps={steps} current={current} />
      <div
        className="flex items-center gap-[22px] bg-linear-100 from-folder/70 to-card to-67% px-4 py-5 @2xl:gap-[38px] @2xl:px-9 @2xl:py-[35px]"
        data-testid="import-now"
      >
        <Scanner>{image}</Scanner>
        <div className="min-w-0 flex-1 text-[13px] text-muted-foreground @2xl:text-sm">
          <div aria-live="polite" aria-atomic="true">
            <p>{status.label}</p>
            <h2 className="mt-1 text-[19px] leading-tight font-semibold tracking-[-0.03em] wrap-anywhere text-foreground tabular-nums @2xl:text-[27px]">
              {status.title}
            </h2>
          </div>
          <Progress
            value={status.percent ?? null}
            aria-label={status.label}
            className="reading-progress my-[9px] h-[7px] bg-section-tab @2xl:mt-[15px] @2xl:mb-[13px]"
            indicatorClassName="rounded-full transition-transform duration-600 motion-reduce:transition-none data-[state=indeterminate]:hidden"
          />
          <p className="@2xl:min-h-[42px]">{status.explanation}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

export function ReadingNotice({ kind }: { kind: ImportKind }) {
  return (
    <Notice
      variant="info"
      title="Poți închide pagina."
      data-testid={kind === 'employees' ? 'employee-processing-can-leave' : 'import-can-leave'}
    >
      Revii din Importuri AI, la {kind === 'employees' ? 'Lucrători' : 'Clienți'}. Vei putea
      verifica propunerea înainte de a salva.
    </Notice>
  );
}

export function ReadingActions({ kind }: { kind: ImportKind }) {
  return (
    <ImportActionBar
      label="Import în curs"
      summary={
        <span className="flex items-center gap-2 text-[13px] font-normal text-muted-foreground">
          <Check className="size-4" aria-hidden="true" />
          Fișierele s-au încărcat
        </span>
      }
    >
      <Button asChild className="max-sm:h-11">
        <Link to={importTabOf(kind)}>
          Înapoi la importuri <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </ImportActionBar>
  );
}
