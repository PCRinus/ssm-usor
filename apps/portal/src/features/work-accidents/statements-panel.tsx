import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { NotebookPen } from 'lucide-react';

import { useListPortalStatements } from '@/api/generated/api';
import { cardClass } from '@/components/page';
import type { Participation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { eventDayOf } from './statement-values';

export function StatementsPanel({ participation }: { participation: Participation }) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const query = useListPortalStatements(participation.participantId, {
    request: apiRequest,
    query: { enabled: participation.employeeId !== null },
  });
  const open = (query.data?.items ?? []).filter((item) => item.state === 'requested');
  if (open.length === 0) return null;

  return (
    <section
      aria-labelledby="statements-title"
      data-testid="home-statements"
      className={cn(cardClass, 'grid gap-3.5 border-primary/25 px-4 py-4 sm:px-5 sm:py-5')}
    >
      <div className="flex items-center gap-2.5">
        <h2 id="statements-title" className="text-base font-semibold sm:text-[1.0625rem]">
          <Trans>Declarații</Trans>
        </h2>
        <span
          data-testid="home-statements-count"
          className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-2 text-[0.8125rem] font-bold text-accent-foreground tabular-nums"
        >
          {open.length}
        </span>
      </div>
      <ul className="-mx-1 grid divide-y">
        {open.map((item) => {
          const day = eventDayOf(item.occurredAt, i18n.locale);
          return (
            <li
              key={item.id}
              data-testid="home-statement"
              className="grid gap-3 px-1 py-2.5 first:pt-0 last:pb-0 sm:flex sm:items-center sm:justify-between"
            >
              <div className="flex gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                  <NotebookPen aria-hidden="true" className="size-4" />
                </span>
                <div className="grid gap-0.5">
                  <p className="font-medium">{t`Evenimentul din ${day}`}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.role === 'medical_declaration'
                      ? item.requestedByName
                        ? t`Cerută de ${item.requestedByName}, pentru certificatul medical`
                        : t`Cerută pentru certificatul medical`
                      : item.form === 'minor'
                        ? item.requestedByName
                          ? t`Cerută de ${item.requestedByName}`
                          : t`Cerută de serviciul SSM`
                        : item.requestedByName
                          ? t`Cerută de ${item.requestedByName}, comisia de cercetare`
                          : t`Cerută de comisia de cercetare`}
                  </p>
                </div>
              </div>
              <Button asChild className="h-12 w-full text-base sm:w-fit sm:px-6">
                <Link
                  to="/declaratii/$statementId"
                  params={{ statementId: item.id }}
                  data-testid="home-statement-write"
                >
                  <Trans>Scrie declarația</Trans>
                </Link>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
