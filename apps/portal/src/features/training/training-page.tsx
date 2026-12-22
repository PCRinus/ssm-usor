import { Trans, useLingui } from '@lingui/react/macro';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link, Navigate } from '@tanstack/react-router';

import { useGetPortalTests, useListPortalTrainingRecords } from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { useParticipation } from '@/features/participation/participation-context';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';
import { useApiRequest } from '@/lib/request';

import {
  type DatedItem,
  pageOf,
  sheetToOpen,
  type TrainingItem,
  trainingItemKey,
  trainingItemsOf,
  useTrainingItemText,
} from './training-items';
import { TrainingTable } from './training-table';

export function TrainingPage() {
  const { t } = useLingui();
  const participation = useParticipation();
  if (participation.employeeId === null) return <Navigate to="/" replace />;
  return (
    <Page testId="training-page">
      <PageHeader replayCopy title={t`Instruiri`} />
      <OwnTraining participantId={participation.participantId} />
    </Page>
  );
}

function OwnTraining({ participantId }: { participantId: string }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const desktop = useIsDesktop();
  const records = useListPortalTrainingRecords(participantId, { request: apiRequest });
  const tests = useGetPortalTests(participantId, { request: apiRequest });

  if (records.isPending || tests.isPending) return <PageLoading />;
  if (records.isError || tests.isError) {
    return (
      <PageFailed
        onRetry={() => {
          void records.refetch();
          void tests.refetch();
        }}
      />
    );
  }

  const { todo, history } = trainingItemsOf(records.data.items, tests.data);
  if (todo.length + history.length === 0) {
    return (
      <p data-replay-copy data-testid="training-empty" className="text-muted-foreground">
        <Trans>Nicio instruire înregistrată încă.</Trans>
      </p>
    );
  }
  if (desktop) {
    return <TrainingTable participantId={participantId} items={[...todo, ...history]} />;
  }
  const rows = (items: TrainingItem[]) => (
    <Rows>
      {items.map((item) => (
        <ItemRow key={trainingItemKey(item)} participantId={participantId} item={item} />
      ))}
    </Rows>
  );
  return (
    <>
      {todo.length > 0 && (
        <Section title={t`De făcut`} testId="training-todo">
          {rows(todo)}
        </Section>
      )}
      {byYear(history).map(([year, items]) => (
        <Section key={year} title={year} replayCopy={false} testId="training-year">
          {rows(items)}
        </Section>
      ))}
    </>
  );
}

function byYear(items: DatedItem[]) {
  const years = new Map<string, DatedItem[]>();
  for (const item of items) {
    const year = item.day.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), item]);
  }
  return [...years];
}

function ItemRow({ participantId, item }: { participantId: string; item: TrainingItem }) {
  const { rowText } = useTrainingItemText();
  const text = rowText(item);
  const sheet = sheetToOpen(item);
  if (sheet) return <TestSheetRow participantId={participantId} result={sheet} text={text} />;
  return (
    <li>
      <Link {...pageOf(item)} data-testid="training-item" className={rowClass}>
        <RowContent {...text} />
      </Link>
    </li>
  );
}

function TestSheetRow({
  participantId,
  result,
  text,
}: {
  participantId: string;
  result: TestResult;
  text: ReturnType<ReturnType<typeof useTrainingItemText>['rowText']>;
}) {
  const opening = useTestSheetOpening(participantId, result);
  return <DocumentRow opening={opening} testId="training-item" {...text} />;
}
