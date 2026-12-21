import {
  countyNames,
  type ItmReport,
  type ItmReportHeaderField,
  printedDate,
} from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Masked } from '@/components/replay';
import { EditAction, Fact, FactList, SectionCard } from '@/components/section-card';
import type { AuthorizationsFocus, OrganizationCompanyFocus } from '@/features/missing-data/focus';

type FixLink =
  | { tab: 'date-firma'; focus: OrganizationCompanyFocus }
  | { tab: 'abilitari'; focus: AuthorizationsFocus };

const fixes: Record<ItmReportHeaderField, FixLink> = {
  organizationName: { tab: 'date-firma', focus: 'legal-name' },
  cui: { tab: 'date-firma', focus: 'cui' },
  tradeRegisterNumber: { tab: 'date-firma', focus: 'trade-register' },
  tradeRegisterDate: { tab: 'date-firma', focus: 'trade-register-date' },
  countyCode: { tab: 'date-firma', focus: 'address' },
  locality: { tab: 'date-firma', focus: 'address' },
  addressLine: { tab: 'date-firma', focus: 'address' },
  postalCode: { tab: 'date-firma', focus: 'postal-code' },
  phone: { tab: 'date-firma', focus: 'phone' },
  email: { tab: 'date-firma', focus: 'email' },
  legalRepresentativeName: { tab: 'date-firma', focus: 'representative-name' },
  legalRepresentativeRole: { tab: 'date-firma', focus: 'representative-role' },
  authorizationCertificateNumber: { tab: 'abilitari', focus: 'certificate' },
  authorizationCertificateDate: { tab: 'abilitari', focus: 'certificate' },
  headOfServiceName: { tab: 'abilitari', focus: 'head-of-service' },
};

const missingNames: Record<ItmReportHeaderField, string> = {
  organizationName: 'denumirea',
  cui: 'CUI-ul',
  tradeRegisterNumber: 'numărul de înregistrare',
  tradeRegisterDate: 'data înregistrării',
  countyCode: 'județul',
  locality: 'localitatea',
  addressLine: 'adresa',
  postalCode: 'codul poștal',
  phone: 'telefonul',
  email: 'emailul',
  legalRepresentativeName: 'numele',
  legalRepresentativeRole: 'funcția',
  authorizationCertificateNumber: 'numărul',
  authorizationCertificateDate: 'data',
  headOfServiceName: 'numele',
};

function FixLinkTo({ fix }: { fix: FixLink }) {
  const label = fix.tab === 'date-firma' ? 'Completează în Date firmă' : 'Completează în Abilitări';
  const className = 'font-normal text-warning-foreground underline underline-offset-4';
  return fix.tab === 'date-firma' ? (
    <Link to="/organizatie/date-firma" search={{ focus: fix.focus }} className={className}>
      {label}
    </Link>
  ) : (
    <Link to="/organizatie/abilitari" search={{ focus: fix.focus }} className={className}>
      {label}
    </Link>
  );
}

function HeaderFact({
  label,
  fields,
  missing,
  frozen,
  testId,
  children,
}: {
  label: string;
  fields: readonly ItmReportHeaderField[];
  missing: ReadonlySet<ItmReportHeaderField>;
  frozen: boolean;
  testId: string;
  children: ReactNode;
}) {
  const absent = fields.filter((field) => missing.has(field));
  if (frozen || absent.length === 0) {
    return (
      <Fact label={label} testId={testId}>
        {children || null}
      </Fact>
    );
  }
  const whole = absent.length === fields.length;
  const fix = fixes[absent[0]!];
  return (
    <Fact label={label} testId={testId}>
      {whole ? <span className="text-warning-foreground">Lipsește</span> : children}
      <span className="mt-0.5 block text-[0.8125rem] font-normal text-warning-foreground">
        {!whole && `Lipsește ${absent.map((field) => missingNames[field]).join(' și ')} · `}
        <FixLinkTo fix={fix} />
      </span>
    </Fact>
  );
}

const joined = (parts: readonly (string | null | false | undefined)[], separator: string) =>
  parts.filter(Boolean).join(separator);

export function ReportHeaderSection({
  report,
  frozen,
  frozenOn,
  onEditNumber,
}: {
  report: ItmReport;
  frozen: boolean;
  frozenOn: string | null;
  onEditNumber: () => void;
}) {
  const { header } = report;
  const missing = new Set(header.missing);
  const fact = (
    label: string,
    testId: string,
    fields: readonly ItmReportHeaderField[],
    value: ReactNode
  ) => (
    <HeaderFact label={label} testId={testId} fields={fields} missing={missing} frozen={frozen}>
      {value}
    </HeaderFact>
  );
  const numberText =
    report.reportNumber || report.reportDate
      ? joined(
          [
            report.reportNumber && `nr. ${report.reportNumber}`,
            report.reportDate && `din ${printedDate(report.reportDate)}`,
          ],
          ' '
        )
      : null;

  return (
    <SectionCard
      title="Antetul raportului"
      help="organizatie.raport-itm-antet"
      description={frozenOn ? `Așa cum era pe ${frozenOn}.` : undefined}
      data-testid="itm-report-header"
    >
      <FactList>
        {fact('Denumire', 'itm-report-header-name', ['organizationName'], header.organizationName)}
        {fact('CUI', 'itm-report-header-cui', ['cui'], header.cui)}
        {fact(
          'Registrul comerțului',
          'itm-report-header-trade-register',
          ['tradeRegisterNumber', 'tradeRegisterDate'],
          joined(
            [
              header.tradeRegisterNumber,
              header.tradeRegisterDate && `din ${printedDate(header.tradeRegisterDate)}`,
            ],
            ' '
          )
        )}
        {fact(
          'Sediul',
          'itm-report-header-address',
          ['addressLine', 'locality', 'countyCode'],
          joined(
            [
              header.addressLine,
              header.locality,
              header.countyCode && `jud. ${countyNames[header.countyCode]}`,
            ],
            ', '
          )
        )}
        {fact('Cod poștal', 'itm-report-header-postal-code', ['postalCode'], header.postalCode)}
        {fact(
          'Telefon și email',
          'itm-report-header-contact',
          ['phone', 'email'],
          joined([header.phone, header.email], ' · ')
        )}
        {fact(
          'Certificat de abilitare',
          'itm-report-header-certificate',
          ['authorizationCertificateNumber', 'authorizationCertificateDate'],
          joined(
            [
              header.authorizationCertificateNumber &&
                `nr. ${header.authorizationCertificateNumber}`,
              header.authorizationCertificateDate &&
                `din ${printedDate(header.authorizationCertificateDate)}`,
            ],
            ' '
          )
        )}
        {fact(
          'Titularul certificatului',
          'itm-report-header-holder',
          ['legalRepresentativeName', 'legalRepresentativeRole'],
          header.legalRepresentativeName ? (
            <>
              <Masked>{header.legalRepresentativeName}</Masked>
              {header.legalRepresentativeRole && `, ${header.legalRepresentativeRole}`}
            </>
          ) : (
            header.legalRepresentativeRole
          )
        )}
        {fact(
          'Conducătorul serviciului extern',
          'itm-report-header-head',
          ['headOfServiceName'],
          header.headOfServiceName && <Masked>{header.headOfServiceName}</Masked>
        )}
      </FactList>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-row-rule pt-4 text-sm">
        <div>
          <p className="text-muted-foreground">Numărul și data raportului</p>
          <p className="font-medium" data-testid="itm-report-number-value">
            {numberText ?? <span className="font-normal text-muted-foreground">—</span>}
          </p>
        </div>
        {!frozen && (
          <EditAction
            empty={numberText === null}
            data-testid="itm-report-number-edit"
            className="max-sm:w-full"
            onClick={onEditNumber}
          />
        )}
      </div>
    </SectionCard>
  );
}
