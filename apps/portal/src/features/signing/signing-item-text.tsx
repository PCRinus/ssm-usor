import { Trans, useLingui } from '@lingui/react/macro';

import { romanianDayOf, useFormatDate } from '@/lib/format';

import { useRequestDocument } from './request-document';
import {
  type AgreementItem,
  employeeNameOf,
  type SigningItem,
  unsettledAgreement,
} from './signing-items';
import { signAsMessages } from './signing-messages';

const noEmployees: ReadonlySet<string> = new Set();

export function SigningItemText({
  item,
  ownEmployeeId,
  employerOnly = false,
  agreementsSigned = noEmployees,
  warnings = true,
  signed = false,
}: {
  item: SigningItem;
  ownEmployeeId: string | null;
  // Every item is an agreement to countersign, which the page says once above the list.
  employerOnly?: boolean;
  // The employees whose agreement no longer needs the warning: signed along with this item, or
  // the participant's own once they signed it.
  agreementsSigned?: ReadonlySet<string>;
  warnings?: boolean;
  signed?: boolean;
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const documentOf = useRequestDocument();

  if (item.kind === 'agreement') {
    return <AgreementText item={item} employerOnly={employerOnly} signed={signed} />;
  }

  const { employee, slot, record, testSheet } = item.request;
  const { title, day } = documentOf(item.request);
  const other = employee.id !== ownEmployeeId ? employeeNameOf(employee) : null;
  const warn = warnings && unsettledAgreement(item.request) && !agreementsSigned.has(employee.id);
  return (
    <span className="grid min-w-0 gap-0.5 wrap-anywhere">
      <span className="font-semibold">{other ? t`${other}: ${title}` : title}</span>
      <span className="line-clamp-2 text-sm text-muted-foreground">
        <time dateTime={day}>{formatDate(day)}</time>
        {slot !== 'trainee' && ` · ${i18n._(signAsMessages[slot])}`}
        {record?.material && ` · ${record.material}`}
        {testSheet && !other && ` · ${t`cu răspunsurile tale`}`}
      </span>
      {warn && (
        <span
          data-testid="signing-item-agreement-warning"
          className="w-fit rounded-sm bg-warning px-1.5 py-0.5 text-sm font-medium text-warning-foreground"
        >
          <Trans>act adițional nesemnat</Trans>
        </span>
      )}
    </span>
  );
}

function AgreementText({
  item,
  employerOnly,
  signed,
}: {
  item: AgreementItem;
  employerOnly: boolean;
  signed: boolean;
}) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  if (item.party === 'employee') {
    return (
      <span className="grid min-w-0 gap-0.5">
        <span className="font-semibold">
          <Trans>Actul adițional</Trans>
        </span>
        <span className="text-sm text-muted-foreground">
          <Trans>Accepți să semnezi în portal</Trans>
        </span>
      </span>
    );
  }
  const employeeSigned =
    item.employeeSignedAt && t`A semnat pe ${formatDate(romanianDayOf(item.employeeSignedAt))}`;
  const employerRole = signed ? t`ai semnat ca angajator` : t`semnezi ca angajator`;
  return (
    <span className="grid min-w-0 gap-0.5 wrap-anywhere">
      <span className="font-semibold">
        {employerOnly ? item.employeeName : t`${item.employeeName}: actul adițional`}
      </span>
      <span className="text-sm text-muted-foreground">
        {[employeeSigned, !employerOnly && employerRole].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}
