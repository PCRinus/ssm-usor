import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';

import { getPortalSigningAgreement, getPortalSigningAgreementLink } from '@/api/generated/api';
import { type DocumentOpening, usePreview } from '@/components/use-preview';
import { romanianDayOf, useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { awaitsEmployee, type OwnAgreementState } from './signing-items';

export function ownAgreementReading({ agreement, unavailable }: OwnAgreementState) {
  return {
    canSign: awaitsEmployee(agreement) && unavailable === null,
    first: agreement === null || agreement.state === 'generated',
    readable: agreement !== null || unavailable === null,
    // The agreement in force stays the worker's to read while a newer text awaits a signature.
    signedAt: agreement?.employerSignedAt ?? agreement?.employeeSignedAt ?? null,
  };
}

/** The text that awaits the worker's signature, drawn up when it is opened. */
export function useOwnAgreementPreview(participantId: string) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  return usePreview({
    load: () => getPortalSigningAgreement(participantId, apiRequest),
    title: t`Actul adițional privind semnarea electronică`,
    pending: t`Se pregătește documentul…`,
    failureOf: () => msg`Nu am putut deschide documentul. Încearcă din nou.`,
  });
}

export function useOwnAgreementOpening(
  participantId: string,
  state: OwnAgreementState
): DocumentOpening | null {
  const apiRequest = useApiRequest();
  const { readable, signedAt } = ownAgreementReading(state);
  const preview = useOwnAgreementPreview(participantId);
  const link = useFileLink({
    queryKey: ['signing-agreement-link', participantId, 'own', signedAt],
    load: (signal) => getPortalSigningAgreementLink(participantId, { ...apiRequest, signal }),
    enabled: signedAt !== null,
    apiRequest,
    disposition: 'inline',
  });
  if (!readable) return null;
  return signedAt === null ? preview : { kind: 'link', link };
}

export function useOwnAgreementText({ agreement, unavailable }: OwnAgreementState) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const day = (iso: string | null) => (iso ? formatDate(romanianDayOf(iso)) : '');
  return unavailable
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
