import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import {
  type PortalClientEmployeesResponse,
  type PortalClientEmployeesResponseItemsItem,
  type PortalSignatureRequestsResponse,
  type PortalSignatureRequestsResponseItemsItem,
} from '@/api/generated/api';
import { PageFailed, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { employeeNameOf } from '@/features/signing/signing-items';
import { useFormatNames } from '@/lib/format';

type Worker = PortalClientEmployeesResponseItemsItem;

const hasState = ({ training }: Worker, state: 'due' | 'overdue') =>
  training.ssm.state === state || training.su.state === state;

export function WorkersSummary({
  workers,
  requests,
  className,
}: {
  workers: UseQueryResult<PortalClientEmployeesResponse>;
  requests: UseQueryResult<PortalSignatureRequestsResponse>;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <Section title={t`Lucrători`} testId="home-workers" className={className}>
      {workers.data && requests.data ? (
        <WorkerRows all={workers.data.items} waiting={requests.data.items} />
      ) : workers.isError || requests.isError ? (
        <>
          <PageFailed
            onRetry={() => {
              if (workers.isError) void workers.refetch();
              if (requests.isError) void requests.refetch();
            }}
          />
          <Rows>
            <SignaturesRow waiting={requests.data?.items ?? []} />
          </Rows>
        </>
      ) : (
        <PageLoading />
      )}
    </Section>
  );
}

// Nothing else in the portal leads to that page, so it stays when the lists cannot be read.
function SignaturesRow({ waiting }: { waiting: PortalSignatureRequestsResponseItemsItem[] }) {
  const { t } = useLingui();
  const names = useFormatNames();
  return (
    <li>
      <Link to="/angajati/semnaturi" data-testid="home-client-signatures" className={rowClass}>
        {waiting.length > 0 ? (
          <RowContent
            title={t({
              message: plural(waiting.length, {
                one: 'Așteptăm o semnătură',
                few: 'Așteptăm # semnături',
                other: 'Așteptăm # de semnături',
              }),
            })}
            description={names([...new Set(waiting.map(({ signerName }) => signerName))])}
          />
        ) : (
          <RowContent
            replayCopy
            title={t`Semnături`}
            description={t`Actele adiționale ale lucrătorilor`}
          />
        )}
      </Link>
    </li>
  );
}

function WorkerRows({
  all,
  waiting,
}: {
  all: Worker[];
  waiting: PortalSignatureRequestsResponseItemsItem[];
}) {
  const { t } = useLingui();
  const names = useFormatNames();
  const overdue = all.filter((worker) => hasState(worker, 'overdue'));
  const due = all.filter((worker) => !hasState(worker, 'overdue') && hasState(worker, 'due'));

  return (
    <Rows>
      {overdue.length > 0 && (
        <li>
          <WorkersLink workers={overdue} testId="home-workers-overdue">
            <RowContent
              title={t({
                message: plural(overdue.length, {
                  one: 'Un lucrător cu instruirea depășită',
                  few: '# lucrători cu instruirea depășită',
                  other: '# de lucrători cu instruirea depășită',
                }),
              })}
              description={names(overdue.map(employeeNameOf))}
            />
          </WorkersLink>
        </li>
      )}
      {due.length > 0 && (
        <li>
          <WorkersLink workers={due} testId="home-workers-due">
            <RowContent
              title={t({
                message: plural(due.length, {
                  one: 'Un lucrător cu instruirea scadentă',
                  few: '# lucrători cu instruirea scadentă',
                  other: '# de lucrători cu instruirea scadentă',
                }),
              })}
              description={names(due.map(employeeNameOf))}
            />
          </WorkersLink>
        </li>
      )}
      <SignaturesRow waiting={waiting} />
      <li>
        <Link to="/angajati" data-testid="home-workers-all" className={rowClass}>
          <RowContent
            title={t`Toți lucrătorii`}
            description={t({
              message: plural(all.length, {
                one: 'o persoană',
                few: '# persoane',
                other: '# de persoane',
              }),
            })}
          />
        </Link>
      </li>
    </Rows>
  );
}

function WorkersLink({
  workers,
  testId,
  children,
}: {
  workers: Worker[];
  testId: string;
  children: ReactNode;
}) {
  const [only, ...others] = workers;
  return only && others.length === 0 ? (
    <Link
      to="/angajati/$employeeId"
      params={{ employeeId: only.id }}
      data-testid={testId}
      className={rowClass}
    >
      {children}
    </Link>
  ) : (
    <Link to="/angajati" data-testid={testId} className={rowClass}>
      {children}
    </Link>
  );
}
