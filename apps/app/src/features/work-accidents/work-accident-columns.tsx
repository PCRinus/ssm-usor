import type { WorkAccidentCaseSummary } from '@ssm-usor/contracts';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';

import { replayMask } from '@/app/observability/replay-masking';
import { openedHere } from '@/app/opener';
import { CellEmpty, CellNote } from '@/components/data-table/cell-note';
import { createDataTableColumns } from '@/components/data-table/columns';

import { deadlineToneText } from './deadline-tone';
import {
  caseDeadline,
  caseTitle,
  consequenceSummary,
  investigatorLabel,
  momentText,
  stepTitle,
} from './work-accident-format';
import { endingLabels, kindLabels } from './work-accident-labels';

const helper = createDataTableColumns<WorkAccidentCaseSummary>();

export function workAccidentColumns({ clientId }: { clientId: string }) {
  return helper.columns([
    helper.display({
      id: 'event',
      header: 'Ce s-a întâmplat',
      meta: { headerClassName: 'min-w-40', skeletonClassName: 'w-32' },
      cell: ({ row }) => (
        <>
          <Link
            to="/clienti/$clientId/accidente-de-munca/$caseId"
            params={{ clientId, caseId: row.original.id }}
            state={openedHere}
            data-testid="work-accident-open"
            className="font-medium tabular-nums hover:underline"
          >
            {momentText(row.original.occurredAt)}
          </Link>
          <CellNote>{kindLabels[row.original.kind]}</CellNote>
        </>
      ),
    }),
    helper.display({
      id: 'victims',
      header: 'Cine a fost implicat',
      meta: {
        headerClassName: 'w-full',
        cellClassName: 'min-w-44 whitespace-normal',
        skeletonClassName: 'w-40',
      },
      cell: ({ row }) =>
        row.original.victims.length > 0 ? (
          <span {...replayMask} data-testid="work-accident-victims">
            {caseTitle(row.original)}
          </span>
        ) : (
          <CellEmpty />
        ),
    }),
    helper.display({
      id: 'consequence',
      header: 'Urmări',
      meta: { cellClassName: 'min-w-40 whitespace-normal', skeletonClassName: 'w-28' },
      cell: ({ row }) => consequenceSummary(row.original.victims) ?? <CellEmpty />,
    }),
    helper.display({
      id: 'route',
      header: 'Cercetează',
      meta: { cellClassName: 'min-w-36 whitespace-normal', skeletonClassName: 'w-28' },
      cell: ({ row }) => investigatorLabel(row.original.route),
    }),
    helper.display({
      id: 'next',
      header: 'Pasul următor',
      meta: { cellClassName: 'min-w-52 whitespace-normal', skeletonClassName: 'w-40' },
      cell: ({ row }) => {
        const { ending, nextStep } = row.original;
        if (ending !== 'none') {
          return (
            <>
              Încheiat
              <CellNote>{endingLabels[ending]}</CellNote>
            </>
          );
        }
        if (!nextStep) return <CellEmpty />;
        const deadline = caseDeadline(row.original, new Date());
        return (
          <>
            <span data-testid="work-accident-next-step" {...replayMask}>
              {stepTitle(nextStep, row.original.victims)}
            </span>
            {deadline && (
              <span
                data-testid="work-accident-next-deadline"
                data-tone={deadline.tone}
                className={cn('mt-1.5 block text-xs', deadlineToneText[deadline.tone])}
                {...replayMask}
              >
                {deadline.text}
              </span>
            )}
          </>
        );
      },
    }),
  ]);
}
