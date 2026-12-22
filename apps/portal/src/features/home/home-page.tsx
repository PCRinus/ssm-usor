import { useLingui } from '@lingui/react/macro';

import {
  useGetPortalEmployeeData,
  useListPortalClientEmployees,
  useListPortalClientSignatureRequests,
  useListPortalResponsiblePersons,
} from '@/api/generated/api';
import { AskProvider } from '@/components/ask-provider';
import { Page, PageHeader, PageLoading } from '@/components/page';
import {
  isAdministrator,
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { AccidentDocuments } from '@/features/work-accidents/accident-documents';
import { useApiRequest } from '@/lib/request';

import { OwnTraining } from './own-training';
import { ResponsiblePersons } from './responsible-persons';
import { useTodos } from './todo';
import { TodoPanel } from './todo-panel';
import { WorkersSummary } from './workers-summary';

export function HomePage() {
  const participation = useParticipation();
  return isAdministrator(participation) ? (
    <AdministratorHome participation={participation} />
  ) : (
    <EmployeeHome participation={participation} />
  );
}

const columns = 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-y-7';

function EmployeeHome({ participation }: { participation: Participation }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const data = useGetPortalEmployeeData(participation.participantId, { request: apiRequest });
  const todos = useTodos(participation);
  const firm = participation.clientName;
  const employee = data.data?.employee;

  return (
    <Page testId="portal-home">
      {data.isPending || todos.isPending ? (
        <PageLoading />
      ) : (
        <>
          <PageHeader
            title={employee ? t`Bună, ${employee.firstName}` : participation.fullName}
            description={employee ? t`${employee.position} la ${firm}` : firm}
          />
          <div className={columns}>
            <div className="grid content-start gap-6 lg:gap-7">
              <TodoPanel {...todos} />
              <AccidentDocuments participation={participation} />
            </div>
            <div className="grid content-start gap-6 lg:gap-7">
              <OwnTraining training={data.data?.training} refetch={() => void data.refetch()} />
              {data.data && <AskProvider provider={data.data.provider} />}
            </div>
          </div>
        </>
      )}
    </Page>
  );
}

function AdministratorHome({ participation }: { participation: Participation }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const { participantId, fullName, clientName: firm } = participation;
  const employed = participation.employeeId !== null;
  const data = useGetPortalEmployeeData(participantId, {
    request: apiRequest,
    query: { enabled: employed },
  });
  const todos = useTodos(participation);
  const workers = useListPortalClientEmployees(participantId, { request: apiRequest });
  const requests = useListPortalClientSignatureRequests(participantId, { request: apiRequest });
  const persons = useListPortalResponsiblePersons(participantId, { request: apiRequest });
  const position = data.data?.employee.position;

  return (
    <Page testId="portal-home">
      {todos.isPending || (employed && data.isPending) ? (
        <PageLoading />
      ) : (
        <>
          <PageHeader
            title={t`Bună ziua`}
            description={
              position
                ? t`${position} și administrator în portal la ${firm}`
                : t`${fullName}, administrator în portal la ${firm}`
            }
          />
          {/* The last row takes the height the taller right column leaves over. */}
          <div className={`${columns} lg:grid-rows-[auto_auto_1fr] lg:*:col-start-1`}>
            <TodoPanel {...todos} />
            <WorkersSummary
              workers={workers}
              requests={requests}
              className="lg:col-start-2! lg:row-span-3 lg:row-start-1"
            />
            {employed && (
              <div className="grid content-start gap-6 lg:gap-7">
                <OwnTraining training={data.data?.training} refetch={() => void data.refetch()} />
                <AccidentDocuments participation={participation} />
              </div>
            )}
            <ResponsiblePersons persons={persons} />
          </div>
        </>
      )}
    </Page>
  );
}
