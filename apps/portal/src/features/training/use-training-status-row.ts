import { useLingui } from '@lingui/react/macro';
import type { TrainingDomain, TrainingState } from '@ssm-usor/contracts';

import type { PortalEmployeeDataResponse } from '@/api/generated/api';
import type { Tone } from '@/components/rows';
import { useFormatDate } from '@/lib/format';
import { trainingDomainNames, trainingStateMessages } from '@/lib/labels';

type TrainingStatus = PortalEmployeeDataResponse['training']['ssm'];

export const trainingStateTones: Record<TrainingState, Tone> = {
  untrained: 'warning',
  current: 'muted',
  due: 'warning',
  overdue: 'danger',
};

export function useTrainingStatusRow() {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();

  function dueText({ state, dueOn }: TrainingStatus) {
    if (state === 'untrained') return t`Instruirea la angajare nu e înregistrată încă.`;
    if (!dueOn) return t`Data următoarei instruiri nu e stabilită.`;
    const day = formatDate(dueOn);
    return state === 'overdue' ? t`Termen: ${day}` : t`Următoarea: ${day}`;
  }

  return (domain: TrainingDomain, status: TrainingStatus) => ({
    title: i18n._(trainingDomainNames[domain]),
    description: dueText(status),
    ...(status.state && {
      state: {
        text: i18n._(trainingStateMessages[status.state]),
        tone: trainingStateTones[status.state],
        testId: `training-state-${domain}`,
      },
    }),
  });
}
