import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { SignatureSlotState } from '@ssm-usor/contracts';
import { FileText } from 'lucide-react';

import { DocumentRow } from '@/components/document-opening';
import { Rows } from '@/components/rows';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';
import { useFormatDate } from '@/lib/format';
import { testTitleMessage } from '@/lib/labels';

const traineeStates: Record<Exclude<SignatureSlotState, 'pending'>, MessageDescriptor> = {
  unassigned: msg`semnătura ta nu a fost cerută încă`,
  signed: msg`semnată electronic`,
  paper: msg`semnată pe hârtie`,
  void: msg`semnătura ta a fost anulată`,
};

export function TestSheetRows({
  participantId,
  results,
}: {
  participantId: string;
  results: TestResult[];
}) {
  return (
    <Rows>
      {results.map((result) => (
        <TestSheetRow key={result.id} participantId={participantId} result={result} />
      ))}
    </Rows>
  );
}

function TestSheetRow({ participantId, result }: { participantId: string; result: TestResult }) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const day = formatDate(result.takenOn);
  const { trainee } = result.sheet.signed;
  return (
    <DocumentRow
      opening={useTestSheetOpening(participantId, result)}
      testId="documents-test-sheet"
      icon={FileText}
      title={i18n._(testTitleMessage(result.domain, result.test))}
      {...(trainee === 'pending'
        ? { description: day, state: { text: t`De semnat`, tone: 'warning' as const } }
        : { description: `${day}, ${i18n._(traineeStates[trainee])}` })}
    />
  );
}
