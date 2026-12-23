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

// A signature still awaited names nobody, but the record says whose it is.
export const slotNameOf = (
  { trainer, verifier, admission }: TrainingRecord,
  slot: Exclude<TrainingRecord['slots'][number]['slot'], 'trainee'>
) => ({ trainer, verifier, admitter: admission })[slot]?.name;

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

export function byYear<T extends { day: string }>(items: T[]) {
  const years = new Map<string, T[]>();
  for (const item of items) {
    const year = item.day.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), item]);
  }
  return [...years];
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
  if (item.kind === 'result' && awaitsTrainee(item)) {
    return linkOptions({ to: '/semneaza', search: { test: item.result.id } });
  }
  const { domain, test } = item.kind === 'result' ? item.result : item;
  return linkOptions({ to: '/instruiri/test/$domain/$test', params: { domain, test } });
}

export function useTrainingTitle() {
  const { t, i18n } = useLingui();
  return (record: Pick<TrainingRecord, 'phase' | 'domain'>) => {
    const phase = i18n._(trainingPhaseMessages[record.phase]);
    const domain = i18n._(trainingDomainMessages[record.domain]);
    return t`${phase} ${domain}`;
  };
}

export function useRecordDay() {
  const { t } = useLingui();
  return (record: TrainingRecord, day: string) =>
    record.source === 'paper' ? t`${day}, de pe fișa pe hârtie` : day;
}
