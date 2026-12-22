import { Trans } from '@lingui/react/macro';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { OpeningFailure, OpeningTrigger } from '@/components/document-opening';
import { cardClass } from '@/components/page';
import { StateText } from '@/components/rows';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';

import {
  pageOf,
  sheetToOpen,
  type TrainingItem,
  trainingItemKey,
  useTrainingItemText,
} from './training-items';

const headClass = 'h-11 bg-transparent text-[0.9375rem] font-medium text-muted-foreground';
const cellClass = 'h-13 text-[0.9375rem]';
const triggerClass =
  "text-left font-medium underline-offset-4 outline-none group-hover/row:underline after:absolute after:inset-0 after:content-[''] focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset";

export function TrainingTable({
  participantId,
  items,
}: {
  participantId: string;
  items: TrainingItem[];
}) {
  const { cells } = useTrainingItemText();
  return (
    <div className={cn(cardClass, 'overflow-hidden')}>
      <Table data-testid="training-table">
        <TableHeader className="[&_tr]:border-border">
          <TableRow>
            <TableHead data-replay-copy className={cn(headClass, 'w-48')}>
              <Trans>Data</Trans>
            </TableHead>
            <TableHead data-replay-copy className={headClass}>
              <Trans>Instruirea sau testul</Trans>
            </TableHead>
            <TableHead data-replay-copy className={cn(headClass, 'w-24')}>
              <Trans>Domeniu</Trans>
            </TableHead>
            <TableHead data-replay-copy className={cn(headClass, 'w-44')}>
              <Trans>Instructor</Trans>
            </TableHead>
            <TableHead data-replay-copy className={cn(headClass, 'w-36')}>
              <Trans>Starea</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const { day, name, domain, trainer, state } = cells(item);
            const sheet = sheetToOpen(item);
            const label = [name, domain, day].filter(Boolean).join(', ');
            return (
              <TableRow
                key={trainingItemKey(item)}
                data-testid="training-item"
                className="group/row relative"
              >
                <TableCell className={cellClass}>{day}</TableCell>
                <TableCell className={cn(cellClass, 'whitespace-normal')}>
                  {sheet ? (
                    <TestSheetTrigger participantId={participantId} result={sheet} label={label}>
                      {name}
                    </TestSheetTrigger>
                  ) : (
                    <Link {...pageOf(item)} aria-label={label} className={triggerClass}>
                      {name}
                    </Link>
                  )}
                </TableCell>
                <TableCell className={cellClass}>{domain}</TableCell>
                <TableCell className={cn(cellClass, 'whitespace-normal wrap-anywhere')}>
                  {trainer}
                </TableCell>
                <TableCell className={cellClass}>
                  {state && <StateText {...state} className="text-[0.9375rem]" />}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function TestSheetTrigger({
  participantId,
  result,
  label,
  children,
}: {
  participantId: string;
  result: TestResult;
  label: string;
  children: ReactNode;
}) {
  const opening = useTestSheetOpening(participantId, result);
  return (
    <>
      <OpeningTrigger opening={opening} label={label} className={triggerClass}>
        {children}
      </OpeningTrigger>
      <OpeningFailure opening={opening} />
    </>
  );
}
