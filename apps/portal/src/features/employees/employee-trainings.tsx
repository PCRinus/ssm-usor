import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';

import type { PortalTrainingRecordsResponse } from '@/api/generated/api';
import { rowClass, RowContent, rowLayout, Rows } from '@/components/rows';
import { SignaturesUnread } from '@/features/signing/signatures-unread';
import {
  type useFirmSignatures,
  useSignerNames,
  type WaitingSignature,
} from '@/features/signing/waiting-signatures';
import {
  byYear,
  slotNameOf,
  useRecordDay,
  useTrainingTitle,
} from '@/features/training/training-items';
import { useFormatDate } from '@/lib/format';
import { testSheetTitleMessage } from '@/lib/labels';

type TrainingRecord = PortalTrainingRecordsResponse['items'][number];
type TestSheet = NonNullable<WaitingSignature['testSheet']>;
type Item =
  | { kind: 'record'; day: string; record: TrainingRecord; mine: boolean }
  | { kind: 'testSheet'; day: string; testSheet: TestSheet; signatures: WaitingSignature[] };

function itemsOf(records: TrainingRecord[], waiting: WaitingSignature[]): Item[] {
  const testSheets = new Map<string, { testSheet: TestSheet; signatures: WaitingSignature[] }>();
  for (const signature of waiting) {
    const { testSheet } = signature;
    if (!testSheet) continue;
    const known = testSheets.get(testSheet.id)?.signatures ?? [];
    testSheets.set(testSheet.id, { testSheet, signatures: [...known, signature] });
  }
  return [
    ...[...testSheets.values()].map((each) => ({
      kind: 'testSheet' as const,
      day: each.testSheet.takenOn,
      ...each,
    })),
    ...records.map((record) => ({
      kind: 'record' as const,
      day: record.heldOn,
      record,
      mine: waiting.some((signature) => signature.mine && signature.record?.id === record.id),
    })),
  ].sort((a, b) => b.day.localeCompare(a.day));
}

export function EmployeeTrainings({
  employeeId,
  employeeName,
  records,
  signatures,
}: {
  employeeId: string;
  employeeName: string | undefined;
  records: TrainingRecord[];
  signatures: ReturnType<typeof useFirmSignatures>;
}) {
  const waiting = (signatures.waiting ?? []).filter(({ employee }) => employee.id === employeeId);
  const items = itemsOf(records, waiting);
  return (
    <>
      {signatures.isError && <SignaturesUnread onRetry={signatures.refetch} />}
      {items.length === 0 ? (
        <p
          data-replay-copy
          data-testid="employee-trainings-empty"
          className="text-muted-foreground"
        >
          <Trans>Nicio instruire înregistrată încă.</Trans>
        </p>
      ) : (
        byYear(items).map(([year, ofYear]) => (
          <section key={year} aria-label={year} className="grid gap-2 not-first-of-type:mt-3">
            <h3 className="text-[0.9375rem] font-medium text-muted-foreground">{year}</h3>
            <Rows>
              {ofYear.map((item) =>
                item.kind === 'record' ? (
                  <RecordRow
                    key={item.record.id}
                    employeeId={employeeId}
                    employeeName={employeeName}
                    record={item.record}
                    mine={item.mine}
                  />
                ) : (
                  <TestSheetRow key={item.testSheet.id} {...item} />
                )
              )}
            </Rows>
          </section>
        ))
      )}
    </>
  );
}

function useWaitingText() {
  const { t } = useLingui();
  const signerNames = useSignerNames();
  return (signatures: Parameters<typeof signerNames>[0], mine: boolean) => {
    if (mine) return t`așteaptă semnătura ta`;
    // The worker's own signature needs no name on the worker's page.
    if (signatures.every(({ slot }) => slot === 'trainee')) return null;
    const people = signerNames(signatures);
    return t`așteaptă semnătura: ${people}`;
  };
}

function RecordRow({
  employeeId,
  employeeName,
  record,
  mine,
}: {
  employeeId: string;
  employeeName: string | undefined;
  record: TrainingRecord;
  mine: boolean;
}) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const recordDay = useRecordDay();
  const trainingTitle = useTrainingTitle();
  const waitingText = useWaitingText();
  const pending = record.slots
    .filter(({ state }) => state === 'pending')
    .map(({ slot }) => ({
      slot,
      signerName: (slot === 'trainee' ? employeeName : slotNameOf(record, slot)) ?? '',
    }));
  return (
    <li>
      <Link
        to="/angajati/$employeeId/instruiri/$recordId"
        params={{ employeeId, recordId: record.id }}
        data-testid="employee-training"
        className={rowClass}
      >
        <RowContent
          title={trainingTitle(record)}
          description={[
            recordDay(record, formatDate(record.heldOn, 'yearless')),
            waitingText(pending, mine),
          ]
            .filter(Boolean)
            .join(', ')}
          {...(pending.length > 0 && { state: { text: t`De semnat`, tone: 'warning' as const } })}
        />
      </Link>
    </li>
  );
}

function TestSheetRow({
  testSheet,
  signatures,
}: {
  testSheet: TestSheet;
  signatures: WaitingSignature[];
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const waitingText = useWaitingText();
  const mine = signatures.some((signature) => signature.mine);
  const content = (
    <RowContent
      title={i18n._(testSheetTitleMessage(testSheet.domain, testSheet.test))}
      description={[formatDate(testSheet.takenOn, 'yearless'), waitingText(signatures, mine)]
        .filter(Boolean)
        .join(', ')}
      state={{ text: t`De semnat`, tone: 'warning' }}
      trailing={mine ? undefined : null}
    />
  );
  return (
    <li>
      {mine ? (
        <Link to="/semneaza" data-testid="employee-training" className={rowClass}>
          {content}
        </Link>
      ) : (
        <div data-testid="employee-training" className={rowLayout}>
          {content}
        </div>
      )}
    </li>
  );
}
