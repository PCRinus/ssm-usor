import { useLingui } from '@lingui/react/macro';
import { linkOptions } from '@tanstack/react-router';

import type { PortalTestsResponse, PortalTrainingRecordsResponse } from '@/api/generated/api';
import type { Tone } from '@/components/rows';
import { type AwaitingTest, awaitingTestsOf } from '@/features/tests/awaiting-tests';
import type { TestResult } from '@/features/tests/use-test-sheet-opening';
import { useFormatDate } from '@/lib/format';
import {
  testNameMessages,
  testSheetTitleMessage,
  testTitleMessage,
  trainingDomainMessages,
  trainingPhaseMessages,
} from '@/lib/labels';

export type TrainingRecord = PortalTrainingRecordsResponse['items'][number];

export type DatedItem =
  | { kind: 'result'; day: string; result: TestResult }
  | { kind: 'record'; day: string; record: TrainingRecord };
export type TrainingItem = ({ kind: 'awaiting' } & AwaitingTest) | DatedItem;

export const traineeStateOf = ({ slots }: TrainingRecord) =>
  slots.find(({ slot }) => slot === 'trainee')?.state;

const awaitsTrainee = (item: DatedItem) =>
  item.kind === 'record'
    ? traineeStateOf(item.record) === 'pending'
    : item.result.sheet.signed.trainee === 'pending';

export function trainingItemsOf(records: TrainingRecord[], tests: PortalTestsResponse) {
  // The sort is stable, so of one day the test comes first, as it follows the training.
  const dated: DatedItem[] = [
    ...[...tests.ssm.results, ...tests.su.results].map((result) => ({
      kind: 'result' as const,
      day: result.takenOn,
      result,
    })),
    ...records.map((record) => ({ kind: 'record' as const, day: record.heldOn, record })),
  ].sort((a, b) => b.day.localeCompare(a.day));
  const awaiting = awaitingTestsOf(tests).map((test) => ({ kind: 'awaiting' as const, ...test }));
  return {
    todo: [...awaiting, ...dated.filter(awaitsTrainee)] as TrainingItem[],
    history: dated.filter((item) => !awaitsTrainee(item)),
  };
}

export const trainingItemKey = (item: TrainingItem) =>
  item.kind === 'awaiting'
    ? `${item.domain}-${item.test}`
    : item.kind === 'record'
      ? item.record.id
      : item.result.id;

// A sheet that waits for the worker's signature is read and signed on the signing page instead.
export const sheetToOpen = (item: TrainingItem) =>
  item.kind === 'result' && item.result.source === 'portal' && !awaitsTrainee(item)
    ? item.result
    : null;

// A result from paper has no sheet in the portal, so it opens what the test asks to know.
export function pageOf(item: TrainingItem) {
  if (item.kind === 'record') {
    return linkOptions({ to: '/instruiri/$recordId', params: { recordId: item.record.id } });
  }
  if (item.kind === 'result' && awaitsTrainee(item)) return linkOptions({ to: '/semneaza' });
  const { domain, test } = item.kind === 'result' ? item.result : item;
  return linkOptions({ to: '/instruiri/test/$domain/$test', params: { domain, test } });
}

export function useTrainingTitle() {
  const { i18n } = useLingui();
  return ({ phase, domain }: TrainingRecord) =>
    `${i18n._(trainingPhaseMessages[phase])} ${i18n._(trainingDomainMessages[domain])}`;
}

export function useTrainingItemText() {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const trainingTitle = useTrainingTitle();

  const toSign = { text: t`De semnat`, tone: 'warning' as Tone };

  function rowText(item: TrainingItem) {
    if (item.kind === 'awaiting') {
      return {
        title: i18n._(testTitleMessage(item.domain, item.test)),
        description: item.inProgress
          ? t`L-ai început; continui de unde ai rămas.`
          : t`Zece întrebări`,
        state: { text: t`De susținut`, tone: 'warning' as Tone },
      };
    }
    const waits = awaitsTrainee(item);
    const day = formatDate(item.day, waits ? 'long' : 'yearless');
    if (item.kind === 'result') {
      const { domain, test } = item.result;
      return waits
        ? { title: i18n._(testSheetTitleMessage(domain, test)), description: day, state: toSign }
        : { title: i18n._(testTitleMessage(domain, test)), description: t`${day}, promovat` };
    }
    return {
      title: trainingTitle(item.record),
      description: item.record.source === 'paper' ? t`${day}, de pe fișa pe hârtie` : day,
      ...(waits && { state: toSign }),
    };
  }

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

  return { rowText, cells };
}
