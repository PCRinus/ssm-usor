import { useLingui } from '@lingui/react/macro';
import { Link, type LinkProps } from '@tanstack/react-router';
import { Phone } from 'lucide-react';

import type { PortalEmployeeDataResponse } from '@/api/generated/api';
import { rowClass, RowContent, rowLayout, Rows, Section } from '@/components/rows';
import { phoneHref } from '@/lib/format';

import { type EmployeeFact, useEmployeeFacts, useMissingFacts } from './employee-facts';

export function MyDataSection({ data }: { data: PortalEmployeeDataResponse }) {
  const { t } = useLingui();
  const { employee, provider } = data;
  const { name, phone } = provider;
  const { work, personal, commute, commuteSummary } = useEmployeeFacts();
  const correction = t`Ceva nu e corect?`;

  return (
    <Section title={t`Datele mele`} testId="account-my-data">
      <Rows>
        <DataRow
          to="/contul-meu/la-locul-de-munca"
          testId="my-data-work"
          title={t`La locul de muncă`}
          facts={work(employee)}
          summary={[employee.position, employee.workplace].filter(Boolean).join(', ')}
        />
        <DataRow
          to="/contul-meu/date-personale"
          testId="my-data-personal"
          title={t`Date personale`}
          facts={personal(employee)}
          summary={t`Domiciliul, studiile și calificarea`}
        />
        <DataRow
          to="/contul-meu/traseul-de-deplasare"
          testId="my-data-commute"
          title={t`Traseul de deplasare`}
          facts={commute(employee)}
          summary={commuteSummary(employee)}
        />
        <li>
          {phone ? (
            <a href={phoneHref(phone)} data-testid="my-data-correction" className={rowClass}>
              <RowContent
                replayCopy
                title={correction}
                description={t`Sună la ${name}, ${phone}`}
                trailing={Phone}
              />
            </a>
          ) : (
            <div data-testid="my-data-correction" className={rowLayout}>
              <RowContent
                replayCopy
                title={correction}
                description={t`Spune-i specialistului SSM: ${name}`}
                trailing={null}
              />
            </div>
          )}
        </li>
      </Rows>
    </Section>
  );
}

function DataRow({
  to,
  testId,
  title,
  facts,
  summary,
}: {
  to: LinkProps['to'];
  testId: string;
  title: string;
  facts: EmployeeFact[];
  summary: string;
}) {
  const missing = useMissingFacts()(facts);
  return (
    <li>
      <Link to={to} data-testid={testId} className={rowClass}>
        <RowContent
          replayCopy
          title={title}
          description={
            missing ? (
              <span className="font-semibold text-warning-foreground">{missing}</span>
            ) : (
              summary
            )
          }
        />
      </Link>
    </li>
  );
}
