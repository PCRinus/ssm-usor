import { useLingui } from '@lingui/react/macro';

import { romanianDayOf, useFormatDate } from '@/lib/format';

import { awaitsEmployee, type OwnAgreementState } from './signing-items';

export function ownAgreementReading({ agreement, unavailable }: OwnAgreementState) {
  const canSign = awaitsEmployee(agreement) && unavailable === null;
  return {
    canSign,
    first: agreement === null || agreement.state === 'generated',
    readable: agreement !== null || unavailable === null,
    // The agreement in force stays the worker's to read while a newer text awaits a signature.
    signedAt:
      agreement && (agreement.state !== 'generated' || !canSign)
        ? (agreement.employerSignedAt ?? agreement.employeeSignedAt)
        : null,
  };
}

export function useOwnAgreementText() {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const day = (iso: string | null) => (iso ? formatDate(romanianDayOf(iso)) : '');
  return ({ agreement, unavailable }: OwnAgreementState) =>
    unavailable
      ? unavailable.reason === 'employee_has_no_address'
        ? t`Specialistul trebuie să-ți adauge mai întâi un email sau un telefon, unde primești codurile de semnare.`
        : t`Specialistul trebuie să completeze mai întâi reprezentantul legal al angajatorului în datele firmei.`
      : agreement?.renewal
        ? t`Ai semnat versiunea actualizată pe ${day(agreement.renewal.employeeSignedAt)}. Așteaptă semnătura angajatorului.`
        : agreement?.textVersion === 1 &&
            agreement.awaiting === 'employee' &&
            agreement.state !== 'generated'
          ? t`Versiunea actualizată așteaptă semnătura ta.`
          : agreement?.state === 'signed_on_paper'
            ? t`Semnat pe hârtie.`
            : agreement?.state === 'in_contract'
              ? t`Clauza este în contractul tău de muncă.`
              : agreement?.state === 'withdrawn'
                ? t`Ai revenit la semnarea de mână: fișele tale se semnează pe hârtie.`
                : agreement?.state === 'signed_electronically'
                  ? t`Semnat electronic de ambele părți pe ${day(agreement.employerSignedAt ?? agreement.signedAt)}.`
                  : agreement?.employeeSignedAt
                    ? t`L-ai semnat pe ${day(agreement.employeeSignedAt)}. Așteaptă semnătura angajatorului.`
                    : t`Așteaptă semnătura ta.`;
}
