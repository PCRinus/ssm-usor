import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';

import { cardClass } from '@/components/page';
import { RowContent, rowLayout, Rows, Section } from '@/components/rows';
import { romanianDayOf, useFormatDate } from '@/lib/format';

import type { TrainingRecord } from './training-items';

type RecordSlot = TrainingRecord['slots'][number];

const roles: Record<Exclude<RecordSlot['slot'], 'trainee'>, MessageDescriptor> = {
  trainer: msg`Instructor`,
  verifier: msg`Verificator`,
  admitter: msg`Admite la lucru`,
};

export function RecordSignatures({ record, trainee }: { record: TrainingRecord; trainee: string }) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const slots = record.slots.filter(({ state }) => state !== 'unassigned' && state !== 'void');
  if (record.source !== 'paper' && slots.length === 0) return null;

  // A signature still awaited names nobody, but the record says whose it is.
  const names = {
    trainer: record.trainer.name,
    verifier: record.verifier?.name,
    admitter: record.admission?.name,
  };
  function textOf({ slot, state, signedAt, signerName }: RecordSlot) {
    const role = slot === 'trainee' ? null : i18n._(roles[slot]);
    const name = slot === 'trainee' ? trainee : (signerName ?? names[slot]);
    const day = state === 'signed' && signedAt && formatDate(romanianDayOf(signedAt));
    if (!role || !name) {
      return {
        title: name ?? role ?? '',
        description: day
          ? t`Semnat electronic pe ${day}`
          : state === 'paper' && t`Semnat pe hârtie`,
      };
    }
    return {
      title: name,
      description: day
        ? t`${role}, semnat electronic pe ${day}`
        : state === 'paper'
          ? t`${role}, semnat pe hârtie`
          : role,
    };
  }

  return (
    <Section title={t`Semnături`} testId="training-record-signatures">
      {record.source === 'paper' ? (
        <p data-replay-copy className={`${cardClass} p-4 leading-relaxed`}>
          <Trans>Transcrisă de pe fișă. Semnată pe hârtie.</Trans>
        </p>
      ) : (
        <Rows>
          {slots.map((slot) => (
            <li
              key={slot.slot}
              data-testid="training-record-signature"
              data-state={slot.state}
              className={rowLayout}
            >
              <RowContent
                {...textOf(slot)}
                {...(slot.state === 'pending' && {
                  state:
                    slot.slot === 'trainee'
                      ? { text: t`De semnat`, tone: 'warning' as const }
                      : { text: t`Nu a semnat încă`, tone: 'muted' as const },
                })}
                trailing={null}
              />
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}
