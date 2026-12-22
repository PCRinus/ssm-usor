import { useLingui } from '@lingui/react/macro';
import { trainingDomains } from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';

import type { PortalEmployeeDataResponse } from '@/api/generated/api';
import { PageFailed } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { useTrainingStatusRow } from '@/features/training/use-training-status-row';

export function OwnTraining({
  training,
  refetch,
}: {
  training: PortalEmployeeDataResponse['training'] | undefined;
  refetch: () => void;
}) {
  const { t } = useLingui();
  const statusRow = useTrainingStatusRow();

  return (
    <Section title={t`Instruirea ta`} testId="home-training">
      {training ? (
        <Rows>
          {trainingDomains.map((domain) => (
            <li key={domain}>
              <Link to="/instruiri" data-testid={`home-training-${domain}`} className={rowClass}>
                <RowContent {...statusRow(domain, training[domain])} />
              </Link>
            </li>
          ))}
        </Rows>
      ) : (
        <PageFailed onRetry={refetch} />
      )}
    </Section>
  );
}
