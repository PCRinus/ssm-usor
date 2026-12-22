import { Trans } from '@lingui/react/macro';
import { cn } from '@ssm-usor/ui/lib/utils';
import { createContext, type ReactNode, useContext } from 'react';

import { cardClass } from './page';

type FactsLayout = 'rows' | 'columns';

const FactsLayoutContext = createContext<FactsLayout>('columns');

export function Facts({
  layout = 'columns',
  testId,
  children,
}: {
  layout?: FactsLayout;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <FactsLayoutContext.Provider value={layout}>
      <dl
        data-testid={testId}
        className={cn(
          'grid gap-y-2.5 text-sm',
          layout === 'columns' && 'sm:grid-cols-2 sm:gap-x-6 sm:gap-y-4 sm:text-[0.9375rem]'
        )}
      >
        {children}
      </dl>
    </FactsLayoutContext.Provider>
  );
}

export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  const columns = useContext(FactsLayoutContext) === 'columns';
  return (
    <div
      className={cn(
        'flex justify-between gap-4',
        columns && 'sm:flex-col sm:justify-start sm:gap-0.5'
      )}
    >
      <dt
        data-replay-copy
        className={cn('shrink-0 text-muted-foreground', columns && 'sm:text-[0.8125rem]')}
      >
        {label}
      </dt>
      <dd className={cn('min-w-0 text-right font-medium break-words', columns && 'sm:text-left')}>
        {children ?? <NotFilled />}
      </dd>
    </div>
  );
}

export function FactRows({
  testId,
  facts,
}: {
  testId?: string;
  facts: { label: string; value: ReactNode }[];
}) {
  return (
    <dl data-testid={testId} className={cn(cardClass, 'divide-y overflow-hidden')}>
      {facts.map(({ label, value }) => (
        <div
          key={label}
          className="flex flex-wrap justify-between gap-x-4 px-4 py-3 text-[0.9375rem]"
        >
          <dt data-replay-copy className="shrink-0 text-muted-foreground">
            {label}
          </dt>
          <dd className="grow text-right font-medium wrap-anywhere">{value ?? <NotFilled />}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NotFilled() {
  return (
    <span className="font-normal text-muted-foreground">
      <Trans>Necompletat</Trans>
    </span>
  );
}
