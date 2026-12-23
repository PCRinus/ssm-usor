import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { cn } from '@ssm-usor/ui/lib/utils';
import type { ReactNode } from 'react';

import { cardClass } from './page';

export function ListTable({
  testId,
  columns,
  children,
}: {
  testId: string;
  columns: { title: string; className?: string }[];
  children: ReactNode;
}) {
  return (
    <div className={cn(cardClass, 'overflow-hidden')}>
      <Table data-testid={testId}>
        <TableHeader className="[&_tr]:border-border">
          <TableRow>
            {columns.map(({ title, className }) => (
              <TableHead
                key={title}
                data-replay-copy
                className={cn(
                  'h-11 bg-transparent text-[0.9375rem] font-medium text-muted-foreground',
                  className
                )}
              >
                {title}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  );
}

export function ListRow({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <TableRow data-testid={testId} className="group/row relative">
      {children}
    </TableRow>
  );
}

export function ListCell({ wraps = false, children }: { wraps?: boolean; children: ReactNode }) {
  return (
    <TableCell className={cn('h-13 text-[0.9375rem]', wraps && 'whitespace-normal wrap-anywhere')}>
      {children}
    </TableCell>
  );
}

// For the one link or button of a ListRow: the whole row opens it.
export const rowTriggerClass =
  "text-left font-medium underline-offset-4 outline-none group-hover/row:underline after:absolute after:inset-0 after:content-[''] focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset";
