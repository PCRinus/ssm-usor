import { useLingui } from '@lingui/react/macro';
import { linkOptions } from '@tanstack/react-router';

import type { PortalTestsResponse, PortalTrainingRecordsResponse } from '@/api/generated/api';
import { type AwaitingTest, awaitingTestsOf } from '@/features/tests/awaiting-tests';
import type { TestResult } from '@/features/tests/use-test-sheet-opening';
import { trainingDomainMessages, trainingPhaseMessages } from '@/lib/labels';

export type TrainingRecord = PortalTrainingRecordsResponse['items'][number];

export type DatedItem =
  | { kind: 'result'; day: string; result: TestResult }
  | { kind: 'record'; day: string; record: TrainingRecord };
export type TrainingItem = ({ kind: 'awaiting' } & AwaitingTest) | DatedItem;

export const traineeStateOf = ({ slots }: TrainingRecord) =>
  slots.find(({ slot }) => slot === 'trainee')?.state;

export const awaitsTrainee = (item: DatedItem) =>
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
