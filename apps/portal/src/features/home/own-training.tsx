import { useLingui } from '@lingui/react/macro';
import { trainingDomains, type TrainingState } from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';

import type { PortalTrainingRecordsResponse } from '@/api/generated/api';
import { PageFailed } from '@/components/page';
import { rowClass, RowContent, Rows, Section, type Tone } from '@/components/rows';
import { useFormatDate } from '@/lib/format';
import { trainingDomainNames, trainingStateMessages } from '@/lib/labels';

const tones: Record<TrainingState, Tone> = {
  untrained: 'warning',
  current: 'muted',
  due: 'warning',
  overdue: 'danger',
};

export function OwnTraining({
  training,
  refetch,
}: {
  training: PortalTrainingRecordsResponse['training'] | undefined;
  refetch: () => void;
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();

  function dueText({ state, dueOn }: PortalTrainingRecordsResponse['training']['ssm']) {
    if (state === 'untrained') return t`Instruirea la angajare nu e înregistrată încă.`;
    if (!dueOn) return t`Data următoarei instruiri nu e stabilită.`;
    const day = formatDate(dueOn);
    return state === 'overdue' ? t`Termen: ${day}` : t`Următoarea: ${day}`;
  }

  return (
    <Section title={t`Instruirea ta`} testId="home-training">
      {training ? (
        <Rows>
          {trainingDomains.map((domain) => {
            const status = training[domain];
            return (
              <li key={domain}>
                <Link to="/instruiri" data-testid={`home-training-${domain}`} className={rowClass}>
                  <RowContent
                    title={i18n._(trainingDomainNames[domain])}
                    description={dueText(status)}
                    {...(status.state && {
                      state: {
                        text: i18n._(trainingStateMessages[status.state]),
                        tone: tones[status.state],
                        testId: `training-state-${domain}`,
                      },
                    })}
                  />
                </Link>
              </li>
            );
          })}
        </Rows>
      ) : (
        <PageFailed onRetry={refetch} />
      )}
    </Section>
  );
}
