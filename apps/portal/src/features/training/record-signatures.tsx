import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SignatureRequestSlot } from '@ssm-usor/contracts';

import { cardClass } from '@/components/page';
import { RowContent, rowLayout, Rows, Section } from '@/components/rows';
import { romanianDayOf, useFormatDate } from '@/lib/format';

import { slotNameOf, type TrainingRecord } from './training-items';

type RecordSlot = TrainingRecord['slots'][number];

const roles: Record<Exclude<RecordSlot['slot'], 'trainee'>, MessageDescriptor> = {
  trainer: msg`Instructor`,
  verifier: msg`Verificator`,
  admitter: msg`Admite la lucru`,
};

export function RecordSignatures({
  record,
  trainee,
  mine,
}: {
  record: TrainingRecord;
  trainee: string;
  mine: ReadonlySet<SignatureRequestSlot>;
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const slots = record.slots.filter(({ state }) => state !== 'unassigned' && state !== 'void');
  if (record.source !== 'paper' && slots.length === 0) return null;

  function textOf({ slot, state, signedAt, signerName }: RecordSlot) {
    const role = slot === 'trainee' ? null : i18n._(roles[slot]);
    const name = slot === 'trainee' ? trainee : (signerName ?? slotNameOf(record, slot));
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
                  state: mine.has(slot.slot)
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
