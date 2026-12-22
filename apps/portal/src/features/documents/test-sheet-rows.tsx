import { useLingui } from '@lingui/react/macro';
import { FileText } from 'lucide-react';

import { DocumentRow } from '@/components/document-opening';
import { Rows } from '@/components/rows';
import { type TestResult, useTestSheetOpening } from '@/features/tests/use-test-sheet-opening';
import { useFormatDate } from '@/lib/format';
import { testTitleMessage } from '@/lib/labels';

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
  return (
    <DocumentRow
      opening={useTestSheetOpening(participantId, result)}
      testId="documents-test-sheet"
      icon={FileText}
      title={i18n._(testTitleMessage(result.domain, result.test))}
      description={formatDate(result.takenOn)}
      {...(result.sheet.signed.trainee === 'pending' && {
        state: { text: t`De semnat`, tone: 'warning' as const },
      })}
    />
  );
}
