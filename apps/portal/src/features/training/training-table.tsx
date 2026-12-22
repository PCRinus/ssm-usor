import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { OpeningFailure, OpeningTrigger } from '@/components/document-opening';
import { ListCell, ListRow, ListTable, rowTriggerClass } from '@/components/list-table';
import { StateText, type Tone } from '@/components/rows';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';
import { useFormatDate } from '@/lib/format';
import { testNameMessages, trainingDomainMessages, trainingPhaseMessages } from '@/lib/labels';

import {
  awaitsTrainee,
  type DatedItem,
  pageOf,
  sheetToOpen,
  traineeStateOf,
  type TrainingItem,
  trainingItemKey,
} from './training-items';

export function TrainingTable({
  participantId,
  items,
}: {
  participantId: string;
  items: TrainingItem[];
}) {
  const { t } = useLingui();
  const cells = useCells();
  return (
    <ListTable
      testId="training-table"
      columns={[
        { title: t`Data`, className: 'w-48' },
        { title: t`Instruirea sau testul` },
        { title: t`Domeniu`, className: 'w-24' },
        { title: t`Instructor`, className: 'w-44' },
        { title: t`Starea`, className: 'w-36' },
      ]}
    >
      {items.map((item) => {
        const { day, name, domain, trainer, state } = cells(item);
        const sheet = sheetToOpen(item);
        const label = [name, domain, day].filter(Boolean).join(', ');
        return (
          <ListRow key={trainingItemKey(item)} testId="training-item">
            <ListCell>{day}</ListCell>
            <ListCell wraps>
              {sheet ? (
                <TestSheetTrigger participantId={participantId} result={sheet} label={label}>
                  {name}
                </TestSheetTrigger>
              ) : (
                <Link {...pageOf(item)} aria-label={label} className={rowTriggerClass}>
                  {name}
                </Link>
              )}
            </ListCell>
            <ListCell>{domain}</ListCell>
            <ListCell wraps>{trainer}</ListCell>
            <ListCell>{state && <StateText {...state} className="text-[0.9375rem]" />}</ListCell>
          </ListRow>
        );
      })}
    </ListTable>
  );
}

function useCells() {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const toSign = { text: t`De semnat`, tone: 'warning' as Tone };

  function cells(item: TrainingItem) {
    if (item.kind === 'awaiting') {
      return {
        day: null,
        name: i18n._(testNameMessages[item.test]),
        domain: i18n._(trainingDomainMessages[item.domain]),
        trainer: null,
        state: {
          text: item.inProgress ? t`De continuat` : t`De susținut`,
          tone: 'warning' as Tone,
        },
      };
    }
    const { domain } = item.kind === 'result' ? item.result : item.record;
    return {
      day: formatDate(item.day),
      name: i18n._(
        item.kind === 'result'
          ? testNameMessages[item.result.test]
          : trainingPhaseMessages[item.record.phase]
      ),
      domain: i18n._(trainingDomainMessages[domain]),
      trainer: item.kind === 'record' ? item.record.trainer.name : null,
      state: awaitsTrainee(item) ? toSign : doneState(item),
    };
  }

  function doneState(item: DatedItem) {
    if (item.kind === 'result') return { text: t`Promovat`, tone: 'muted' as Tone };
    const trainee = traineeStateOf(item.record);
    if (item.record.source === 'paper' || trainee === 'paper') {
      return { text: t`Pe hârtie`, tone: 'muted' as Tone };
    }
    return trainee === 'signed' ? { text: t`Semnată`, tone: 'muted' as Tone } : null;
  }

  return cells;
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
      <OpeningTrigger opening={opening} label={label} className={rowTriggerClass}>
        {children}
      </OpeningTrigger>
      <OpeningFailure opening={opening} />
    </>
  );
}
