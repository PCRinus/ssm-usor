import { Trans, useLingui } from '@lingui/react/macro';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link, Navigate } from '@tanstack/react-router';

import { useGetPortalTests, useListPortalTrainingRecords } from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section, type Tone } from '@/components/rows';
import { useParticipation } from '@/features/participation/participation-context';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';
import { useFormatDate } from '@/lib/format';
import { testSheetTitleMessage, testTitleMessage } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

import {
  awaitsTrainee,
  type DatedItem,
  pageOf,
  sheetToOpen,
  type TrainingItem,
  trainingItemKey,
  trainingItemsOf,
  useTrainingTitle,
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
  const rowText = useRowText();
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
        <ItemRow
          key={trainingItemKey(item)}
          participantId={participantId}
          item={item}
          text={rowText(item)}
        />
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

function useRowText() {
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

  return rowText;
}

function byYear(items: DatedItem[]) {
  const years = new Map<string, DatedItem[]>();
  for (const item of items) {
    const year = item.day.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), item]);
  }
  return [...years];
}

type RowText = Omit<Parameters<typeof RowContent>[0], 'busy' | 'trailing'>;

function ItemRow({
  participantId,
  item,
  text,
}: {
  participantId: string;
  item: TrainingItem;
  text: RowText;
}) {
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
  text: RowText;
}) {
  const opening = useTestSheetOpening(participantId, result);
  return <DocumentRow opening={opening} testId="training-item" {...text} />;
}
