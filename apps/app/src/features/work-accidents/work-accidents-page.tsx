import type { WorkAccidentCaseSummary } from '@ssm-usor/contracts';
import { countOf } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { Plus, Siren } from 'lucide-react';
import { useMemo, useState } from 'react';

import { getListWorkAccidentsQueryKey, useListWorkAccidents } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { DataTable } from '@/components/data-table/data-table';
import { EmptyState } from '@/components/empty-state';
import { ListActions, ListCardHeader, ListCount } from '@/components/list-card-header';
import { WorkersListError } from '@/features/employees/workers-list';

import { IntakeDialog } from './intake-dialog';
import { workAccidentColumns } from './work-accident-columns';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

const rowKey = (row: WorkAccidentCaseSummary) => row.id;

export function WorkAccidentsPage() {
  const { client } = clientRoute.useLoaderData();
  const clientId = client.id;
  const readOnly = client.archivedAt !== null;
  const { request, ready, key } = useApi();
  const navigate = useNavigate();
  const [intake, setIntake] = useState(false);
  const cases = useListWorkAccidents(clientId, {
    request,
    query: { queryKey: key(getListWorkAccidentsQueryKey(clientId)), enabled: ready },
  });
  const items = cases.data?.items;
  const columns = useMemo(() => workAccidentColumns({ clientId }), [clientId]);
  const open = (row: WorkAccidentCaseSummary) =>
    void navigate({
      to: '/clienti/$clientId/accidente-de-munca/$caseId',
      params: { clientId, caseId: row.id },
      state: openedHere,
    });
  const announce = (
    <Button data-testid="work-accidents-announce" onClick={() => setIntake(true)}>
      <Plus aria-hidden="true" />
      Anunță un eveniment
    </Button>
  );
  const empty = cases.isSuccess && items?.length === 0;

  return (
    <div data-testid="work-accidents-page">
      {!empty && (
        <ListCardHeader data-testid="work-accidents-toolbar">
          <ListActions
            count={
              items && (
                <ListCount testId="work-accidents-count">
                  {countOf(items.length, 'eveniment', 'evenimente')}
                </ListCount>
              )
            }
          >
            {!readOnly && cases.isSuccess && announce}
          </ListActions>
        </ListCardHeader>
      )}
      <DataTable
        testId="work-accidents-table"
        rowTestId="work-accidents-row"
        label="Accidentele de muncă ale clientului"
        columns={columns}
        data={items}
        rowKey={rowKey}
        onRowClick={open}
        status={!request.baseUrl ? 'error' : cases.status}
        isFetching={cases.isFetching}
        error={
          <WorkersListError
            error={cases.error}
            testId="work-accidents"
            notFound="Clientul nu mai există în organizația ta."
            onRetry={request.baseUrl ? () => void cases.refetch() : undefined}
            retrying={cases.isFetching}
            message="Nu am putut încărca accidentele de muncă. Încearcă din nou."
          />
        }
        empty={
          <EmptyState
            icon={Siren}
            title="Niciun eveniment anunțat"
            data-testid="work-accidents-empty"
            actions={!readOnly && announce}
          >
            Când se întâmplă un accident sau un incident periculos la acest client, anunță-l de
            aici. Fiecare eveniment apare apoi cu pașii și termenele lui.
          </EmptyState>
        }
      />
      {!readOnly && (
        <IntakeDialog
          open={intake}
          clientId={clientId}
          onClose={() => setIntake(false)}
          onCreated={(caseId) =>
            void navigate({
              to: '/clienti/$clientId/accidente-de-munca/$caseId',
              params: { clientId, caseId },
              state: openedHere,
            })
          }
        />
      )}
    </div>
  );
}
