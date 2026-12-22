import { Trans, useLingui } from '@lingui/react/macro';
import { searchTerms } from '@ssm-usor/contracts/list-paging';
import { Input } from '@ssm-usor/ui/components/input';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link, Navigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { useListPortalClientEmployees } from '@/api/generated/api';
import { Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section, StateText } from '@/components/rows';
import { isAdministrator, useParticipation } from '@/features/participation/participation-context';
import { SignaturesUnread } from '@/features/signing/signatures-unread';
import { employeeNameOf } from '@/features/signing/signing-items';
import { useFirmSignatures, type WaitingSignature } from '@/features/signing/waiting-signatures';
import { useApiRequest } from '@/lib/request';

import { EmployeesTable } from './employees-table';
import { useAttentionText } from './use-attention-text';
import { byAttention, type Worker } from './worker-attention';

export function EmployeesPage() {
  const participation = useParticipation();
  if (!isAdministrator(participation)) return <Navigate to="/" replace />;
  return (
    <Page testId="employees-page">
      <Employees participantId={participation.participantId} />
    </Page>
  );
}

function Employees({ participantId }: { participantId: string }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const desktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const employees = useListPortalClientEmployees(participantId, { request: apiRequest });
  // The table says nothing about signatures, so it does not ask for them.
  const signatures = useFirmSignatures(participantId, !desktop);
  const isPending = employees.isPending || (!desktop && signatures.isPending);
  const workers = employees.isError ? [] : (employees.data?.items ?? []);
  const found = named(workers, query);

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-center">
        <PageHeader replayCopy title={t`Lucrători`} />
        {!isPending && workers.length > 0 && <NameSearch value={query} onChange={setQuery} />}
      </div>
      {isPending ? (
        <PageLoading />
      ) : employees.isError ? (
        <PageFailed onRetry={() => void employees.refetch()} />
      ) : workers.length === 0 ? (
        <p data-replay-copy data-testid="employees-empty" className="text-muted-foreground">
          <Trans>Niciun lucrător înregistrat încă.</Trans>
        </p>
      ) : (
        <>
          {!desktop && signatures.isError && <SignaturesUnread onRetry={signatures.refetch} />}
          {found.length === 0 ? (
            <p data-replay-copy data-testid="employees-no-match" className="text-muted-foreground">
              <Trans>Niciun lucrător cu acest nume.</Trans>
            </p>
          ) : desktop ? (
            <EmployeesTable workers={found} />
          ) : (
            <EmployeeGroups workers={found} waiting={signatures.waiting} />
          )}
        </>
      )}
    </>
  );
}

function named(workers: Worker[], query: string) {
  const terms = searchTerms(query);
  if (terms.length === 0) return workers;
  return workers.filter((worker) => {
    const name = searchTerms(employeeNameOf(worker)).join(' ');
    return terms.every((term) => name.includes(term));
  });
}

function NameSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useLingui();
  return (
    <label className="relative block">
      <span data-replay-copy className="sr-only">
        <Trans>Caută un lucrător după nume</Trans>
      </span>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        data-testid="employees-search"
        placeholder={t`Caută după nume`}
        className="h-12 bg-card pl-10.5 text-base md:text-base"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function EmployeeGroups({
  workers,
  waiting,
}: {
  workers: Worker[];
  waiting: WaitingSignature[] | null;
}) {
  const { t } = useLingui();
  const attentionText = useAttentionText();
  const { toSolve, upToDate } = byAttention(workers, waiting ?? []);
  return (
    <>
      {toSolve.length > 0 && (
        <Section title={t`De rezolvat`} testId="employees-to-solve">
          <Rows>
            {toSolve.map(({ worker, attention }) => (
              <EmployeeRow key={worker.id} worker={worker}>
                <StateText
                  text={attentionText(attention)}
                  tone={attention.overdue.length > 0 ? 'danger' : 'warning'}
                  testId="employee-attention"
                  className="mt-0.5 block"
                />
              </EmployeeRow>
            ))}
          </Rows>
        </Section>
      )}
      {upToDate.length > 0 && (
        <Section title={waiting ? t`La zi` : t`Cu instruirea la zi`} testId="employees-up-to-date">
          <Rows>
            {upToDate.map(({ worker }) => (
              <EmployeeRow key={worker.id} worker={worker} />
            ))}
          </Rows>
        </Section>
      )}
    </>
  );
}

function EmployeeRow({ worker, children }: { worker: Worker; children?: ReactNode }) {
  return (
    <li>
      <Link
        to="/angajati/$employeeId"
        params={{ employeeId: worker.id }}
        data-testid="employee-row"
        className={rowClass}
      >
        <RowContent
          title={employeeNameOf(worker)}
          description={
            <>
              {[worker.position, worker.workplace].filter(Boolean).join(', ')}
              {children}
            </>
          }
        />
      </Link>
    </li>
  );
}
