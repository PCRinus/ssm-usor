import { cn } from '@ssm-usor/ui/lib/utils';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cardClass } from './page';

export function Section({
  title,
  testId,
  className,
  children,
}: {
  title: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className={cn('grid content-start gap-2.5', className)}
    >
      <h2 data-replay-copy className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Rows({ testId, children }: { testId?: string; children: ReactNode }) {
  return (
    <ul data-testid={testId} className={cn(cardClass, 'divide-y overflow-hidden')}>
      {children}
    </ul>
  );
}

// For the link or the button around a RowContent.
export const rowClass =
  'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset';

export type Tone = 'muted' | 'warning' | 'danger';

const toneClasses: Record<Tone, string> = {
  muted: 'text-muted-foreground',
  warning: 'font-semibold text-warning-foreground',
  danger: 'font-semibold text-destructive',
};

export function RowContent({
  icon: Icon,
  title,
  description,
  state,
  trailing: Trailing = ChevronRight,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  state?: { text: string; tone: Tone; testId?: string };
  trailing?: LucideIcon | null;
}) {
  return (
    <>
      {Icon && <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
      <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
        <span className="font-medium">{title}</span>
        {description && <span className="text-sm text-muted-foreground">{description}</span>}
      </span>
      {state && (
        <span
          data-testid={state.testId}
          data-tone={state.tone}
          className={cn('shrink-0 text-sm', toneClasses[state.tone])}
        >
          {state.text}
        </span>
      )}
      {Trailing && (
        <Trailing aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      )}
    </>
  );
}
