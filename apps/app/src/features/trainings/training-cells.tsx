import type { TrainingPhase, TrainingSignatureState, TrainingTrainer } from '@ssm-usor/contracts';
import { trainingPhaseLabels } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  LoaderCircle,
  Lock,
  MoreHorizontal,
  Pencil,
  PenLine,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { CellNote } from '@/components/data-table/cell-note';
import { Masked } from '@/components/replay';
import type { trainingLocks } from '@/features/signatures/use-record-signatures';

import { NotOnSheet } from './not-on-sheet';
import { notOnSheet } from './training-format';

export function TrainerCell({ trainer }: { trainer: TrainingTrainer }) {
  return (
    <>
      {trainer.name === null ? (
        <NotOnSheet>{notOnSheet.name}</NotOnSheet>
      ) : (
        <Masked>{trainer.name}</Masked>
      )}
      {trainer.jobTitle && <CellNote>{trainer.jobTitle}</CellNote>}
    </>
  );
}

export function SignatureState({
  state,
  label,
  testId,
}: {
  state: TrainingSignatureState;
  label: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-state={state}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap',
        state === 'pending' && 'font-medium text-warning-foreground'
      )}
    >
      {state === 'pending' && <PenLine aria-hidden="true" className="size-3.5 shrink-0" />}
      {state === 'electronic' && (
        <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      {label}
    </span>
  );
}

export function TrainingActions({
  locks,
  label,
  testId,
  checking = false,
  checkFailed = false,
  onRetryCheck,
  onOpenChange,
  onEdit,
  onDelete,
}: {
  locks: ReturnType<typeof trainingLocks>;
  label: string;
  testId: string;
  checking?: boolean;
  checkFailed?: boolean;
  onRetryCheck?: () => void;
  onOpenChange?: (open: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const lock = locks.edit ?? locks.delete;
  const editDisabled = locks.edit !== null || checking || checkFailed;
  const deleteDisabled = locks.delete !== null || checking || checkFailed;
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-testid={`${testId}-row-menu`}
          aria-label={`Acțiuni pentru instruirea ${label}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        {lock && (
          <DropdownMenuLabel
            data-testid={`${testId}-lock`}
            className="text-xs font-normal text-muted-foreground"
          >
            <Lock aria-hidden="true" className="mr-1 inline size-3.5 align-[-2px]" />
            {lock}
          </DropdownMenuLabel>
        )}
        {checking && (
          <DropdownMenuLabel
            data-testid={`${testId}-checking`}
            className="text-xs font-normal text-muted-foreground"
          >
            <LoaderCircle
              aria-hidden="true"
              className="mr-1 inline size-3.5 animate-spin align-[-2px]"
            />
            Se verifică semnăturile…
          </DropdownMenuLabel>
        )}
        {checkFailed && (
          <>
            <DropdownMenuLabel
              data-testid={`${testId}-check-error`}
              className="text-xs font-normal text-destructive-foreground"
            >
              Nu am putut verifica semnăturile.
            </DropdownMenuLabel>
            {onRetryCheck && (
              <DropdownMenuItem
                data-testid={`${testId}-check-retry`}
                onSelect={(event) => {
                  event.preventDefault();
                  onRetryCheck();
                }}
              >
                <RotateCw aria-hidden="true" />
                Încearcă din nou
              </DropdownMenuItem>
            )}
          </>
        )}
        <DropdownMenuItem data-testid={`${testId}-edit`} disabled={editDisabled} onSelect={onEdit}>
          <Pencil aria-hidden="true" />
          Modifică
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid={`${testId}-delete`}
          variant="destructive"
          disabled={deleteDisabled}
          onSelect={onDelete}
        >
          <Trash2 aria-hidden="true" />
          Șterge
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PhaseCell({ phase, note }: { phase: TrainingPhase; note: ReactNode }) {
  return (
    <>
      <span className="font-medium">{trainingPhaseLabels[phase]}</span>
      <CellNote>{note}</CellNote>
    </>
  );
}
