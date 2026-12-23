import { Trans } from '@lingui/react/macro';
import { cn } from '@ssm-usor/ui/lib/utils';
import type { ReactNode } from 'react';

import { cardClass } from './page';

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

function NotFilled() {
  return (
    <span className="font-normal text-muted-foreground">
      <Trans>Necompletat</Trans>
    </span>
  );
}
