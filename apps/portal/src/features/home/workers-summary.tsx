import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import {
  type PortalClientEmployeesResponseItemsItem,
  useListPortalClientEmployees,
  useListPortalClientSignatureRequests,
} from '@/api/generated/api';
import { PageFailed, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { employeeNameOf } from '@/features/signing/signing-items';
import { useFormatNames } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

type Worker = PortalClientEmployeesResponseItemsItem;

const hasState = ({ training }: Worker, state: 'due' | 'overdue') =>
  training.ssm.state === state || training.su.state === state;

export function WorkersSummary({
  participantId,
  className,
}: {
  participantId: string;
  className?: string;
}) {
  const { t } = useLingui();
  const names = useFormatNames();
  const apiRequest = useApiRequest();
  const workers = useListPortalClientEmployees(participantId, { request: apiRequest });
  const requests = useListPortalClientSignatureRequests(participantId, { request: apiRequest });
  const title = t`Lucrători`;

  if (workers.isPending || requests.isPending || workers.isError || requests.isError) {
    return (
      <Section title={title} className={className}>
        {workers.isError || requests.isError ? (
          <PageFailed
            onRetry={() => {
              void workers.refetch();
              void requests.refetch();
            }}
          />
        ) : (
          <PageLoading />
        )}
      </Section>
    );
  }

  const all = workers.data.items;
  const overdue = all.filter((worker) => hasState(worker, 'overdue'));
  const due = all.filter((worker) => !hasState(worker, 'overdue') && hasState(worker, 'due'));
  const waiting = requests.data.items;

  return (
    <Section title={title} testId="home-workers" className={className}>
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
        {waiting.length > 0 && (
          <li>
            <Link
              to="/angajati/semnaturi"
              data-testid="home-client-signatures"
              className={rowClass}
            >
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
            </Link>
          </li>
        )}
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
    </Section>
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
