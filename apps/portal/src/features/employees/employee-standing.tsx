import { useLingui } from '@lingui/react/macro';
import { type TrainingDomain, trainingDomains } from '@ssm-usor/contracts';

import { RowContent, rowLayout, Rows, StateText } from '@/components/rows';
import { useTrainingStatusRow } from '@/features/training/use-training-status-row';
import { useFormatDate } from '@/lib/format';
import { portalTestState, testStateMessages } from '@/lib/labels';

import type { Worker } from './worker-attention';

export function EmployeeStanding({ employee }: { employee: Worker }) {
  const statusRow = useTrainingStatusRow();
  return (
    <Rows>
      {trainingDomains.map((domain) => {
        const { description, ...row } = statusRow(domain, employee.training[domain]);
        return (
          <li key={domain} data-testid={`employee-training-${domain}`} className={rowLayout}>
            <RowContent
              {...row}
              description={
                <>
                  {description}
                  <TestLine domain={domain} test={employee.tests[domain]} />
                </>
              }
              trailing={null}
            />
          </li>
        );
      })}
    </Rows>
  );
}

function TestLine({
  domain,
  test,
}: {
  domain: TrainingDomain;
  test: Worker['tests'][TrainingDomain];
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const state = portalTestState(test.state);
  if (!state) return null;
  const day = state === 'passed' && test.lastPassedOn && formatDate(test.lastPassedOn);
  return (
    <StateText
      text={day ? t`Test promovat pe ${day}` : i18n._(testStateMessages[state])}
      tone={test.awaitingTest ? 'warning' : 'muted'}
      testId={`employee-test-${domain}`}
      className="mt-0.5 block"
    />
  );
}
