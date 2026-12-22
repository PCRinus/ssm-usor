import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { TrainingDomain } from '@ssm-usor/contracts';

import { useSignerNames, type WaitingSignature } from '@/features/signing/waiting-signatures';
import { useFormatConjunction, useFormatDate } from '@/lib/format';
import { trainingDomainMessages } from '@/lib/labels';

import type { Attention } from './worker-attention';

const domainOf = ({ record, testSheet }: WaitingSignature) => (record ?? testSheet)?.domain;

export function useAttentionText() {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const conjunction = useFormatConjunction();
  const signerNames = useSignerNames();
  const named = (domains: TrainingDomain[]) =>
    conjunction(domains.map((domain) => i18n._(trainingDomainMessages[domain])));

  function overdueText({ day: iso, domains }: Attention['overdue'][number]) {
    const which = named(domains);
    // With its year: an overdue day may be years back.
    const day = formatDate(iso);
    return t({
      message: plural(domains.length, {
        one: `${which} depășită din ${day}`,
        few: `${which} depășite din ${day}`,
        other: `${which} depășite din ${day}`,
      }),
    });
  }

  function dueText({ day: iso, domains }: Attention['due'][number]) {
    const which = named(domains);
    const day = formatDate(iso, 'yearless');
    return t`${which} până la ${day}`;
  }

  function untrainedText(domains: TrainingDomain[]) {
    const which = named(domains);
    return t`fără instruire ${which}`;
  }

  function testsText(domains: TrainingDomain[]) {
    const which = named(domains);
    return t({
      message: plural(domains.length, {
        one: `are de susținut testul ${which}`,
        few: `are de susținut testele ${which}`,
        other: `are de susținut testele ${which}`,
      }),
    });
  }

  // A domain already named earlier in the line is not repeated; the signatures are then counted.
  function toSignText(waiting: WaitingSignature[], alreadyNamed: ReadonlySet<TrainingDomain>) {
    const domains = [...new Set(waiting.flatMap((each) => domainOf(each) ?? []))];
    if (domains.length > 0 && !domains.some((domain) => alreadyNamed.has(domain))) {
      const which = named(domains);
      return t`${which} de semnat`;
    }
    return t({
      message: plural(waiting.length, {
        one: 'una de semnat',
        few: '# de semnat',
        other: '# de semnat',
      }),
    });
  }

  function othersToSignTexts(waiting: WaitingSignature[]) {
    const others = waiting.filter(({ mine }) => !mine);
    const people = signerNames(others);
    return [
      ...(waiting.some(({ mine }) => mine) ? [t`așteaptă semnătura ta`] : []),
      ...(others.length > 0 ? [t`așteaptă semnătura: ${people}`] : []),
    ];
  }

  return ({ overdue, untrained, due, tests, waiting }: Attention) => {
    const own = waiting.filter(({ slot }) => slot === 'trainee');
    const alreadyNamed = new Set([
      ...[...overdue, ...due].flatMap(({ domains }) => domains),
      ...untrained,
      ...tests,
    ]);
    const line = [
      ...overdue.map(overdueText),
      ...(untrained.length > 0 ? [untrainedText(untrained)] : []),
      ...due.map(dueText),
      ...(tests.length > 0 ? [testsText(tests)] : []),
      ...(own.length > 0 ? [toSignText(own, alreadyNamed)] : []),
      ...othersToSignTexts(waiting.filter(({ slot }) => slot !== 'trainee')),
    ].join(', ');
    return line.charAt(0).toLocaleUpperCase(i18n.locale) + line.slice(1);
  };
}
