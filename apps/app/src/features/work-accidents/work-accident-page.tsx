import { Button } from '@ssm-usor/ui/components/button';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { toast } from '@ssm-usor/ui/lib/toast';
import { type ErrorComponentProps, getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  deleteWorkAccident,
  getGetWorkAccidentQueryKey,
  useGetWorkAccident,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { NotFound, RouteError } from '@/app/route-states';
import { BackLink } from '@/components/back-link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useMe } from '@/features/account/use-me';
import { CurrentClientHeaderFact } from '@/features/clients/client-fact';
import { HeaderFact, RecordHeader, RecordHeaderPending } from '@/features/clients/record-header';
import { formatRoDateOf } from '@/lib/dates';

import { CaseEndingActions } from './case-ending-actions';
import { caseItms } from './case-itm';
import { CaseFactsSection, OpisSection, SendingsSection, VictimsSection } from './case-sections';
import { CaseSteps } from './case-steps';
import { EvidenceSection } from './evidence-section';
import type { AccidentCase } from './steps/step-parts';
import { caseFailure } from './use-case-actions';
import { caseTitle, consequenceSummary, investigatorLabel } from './work-accident-format';
import { endingLabels } from './work-accident-labels';
import { refreshWorkAccidents } from './work-accident-queries';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');
const caseRoute = getRouteApi('/_authenticated/clienti/$clientId/accidente-de-munca/$caseId');

export function WorkAccidentPage() {
  const { clientId, caseId } = caseRoute.useParams();
  const { client } = clientRoute.useLoaderData();
  const { request, ready, key } = useApi();
  const query = useGetWorkAccident(clientId, caseId, {
    request,
    query: { queryKey: key(getGetWorkAccidentQueryKey(clientId, caseId)), enabled: ready },
  });
  const accident = query.data?.case;
  if (!accident) return <WorkAccidentPending />;
  const readOnly = client.archivedAt !== null || accident.ending !== 'none';
  const { itm, seatItm, fromSeat } = caseItms(accident.place, client.countyCode);

  return (
    <div data-testid="work-accident-page" className="grid gap-5">
      <CaseHeader
        accident={accident}
        itmName={itm?.name ?? null}
        clientArchived={client.archivedAt !== null}
      />
      <CaseSteps
        accident={accident}
        readOnly={readOnly}
        itms={{ itm, seatItm, itmFromSeat: fromSeat }}
      />
      <CaseFactsSection accident={accident} readOnly={readOnly} itmName={itm?.name ?? null} />
      <VictimsSection accident={accident} readOnly={readOnly} />
      <OpisSection accident={accident} />
      <EvidenceSection accident={accident} readOnly={readOnly} />
      <SendingsSection accident={accident} readOnly={readOnly} />
    </div>
  );
}

function CaseHeader({
  accident,
  itmName,
  clientArchived,
}: {
  accident: AccidentCase;
  itmName: string | null;
  clientArchived: boolean;
}) {
  const me = useMe();
  const isOwner = me.data?.membership?.role === 'owner';
  const [deleting, setDeleting] = useState(false);
  const communicated =
    accident.steps.some((step) => step.step === 'communication' && step.state === 'done') ||
    accident.sendings.some((sending) => sending.step === 'communication');
  const consequence = consequenceSummary(accident.victims);

  return (
    <>
      <RecordHeader
        back={<WorkAccidentBack />}
        title={`${caseTitle(accident)} · ${formatRoDateOf(accident.occurredAt)}`}
        personal
        facts={
          <>
            <CurrentClientHeaderFact />
            {consequence && (
              <HeaderFact label="Urmări">
                <span data-testid="work-accident-header-consequence" {...replayMask}>
                  {consequence}
                </span>
              </HeaderFact>
            )}
            <HeaderFact label="Cercetează">
              <span data-testid="work-accident-header-route">
                {investigatorLabel(accident.route, itmName)}
              </span>
            </HeaderFact>
            {accident.ending !== 'none' && (
              <HeaderFact label="Încheiat">
                <span data-testid="work-accident-header-ending">
                  {endingLabels[accident.ending]}
                </span>
              </HeaderFact>
            )}
          </>
        }
        actions={
          !clientArchived && (
            <>
              <CaseEndingActions accident={accident} />
              {isOwner && !communicated && accident.ending === 'none' && (
                <Button
                  variant="destructive-outline"
                  size="sm"
                  data-testid="work-accident-delete"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 aria-hidden="true" />
                  Șterge dosarul…
                </Button>
              )}
            </>
          )
        }
      />
      <DeleteCaseDialog accident={accident} open={deleting} onClose={() => setDeleting(false)} />
    </>
  );
}

function DeleteCaseDialog({
  accident,
  open,
  onClose,
}: {
  accident: AccidentCase;
  open: boolean;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    try {
      await deleteWorkAccident(accident.clientId, accident.id, request);
      await navigate({
        to: '/clienti/$clientId/accidente-de-munca',
        params: { clientId: accident.clientId },
      });
      queryClient.removeQueries({
        queryKey: getGetWorkAccidentQueryKey(accident.clientId, accident.id),
      });
      await refreshWorkAccidents(queryClient, accident.clientId);
      toast.success('Dosarul a fost șters.');
    } catch (cause) {
      setError(caseFailure(cause, 'Nu am putut șterge dosarul. Încearcă din nou.'));
    }
  }

  return (
    <ConfirmDialog
      open={open}
      error={error}
      destructive
      testId="work-accident-delete"
      title="Ștergi dosarul?"
      confirmLabel="Șterge dosarul"
      pendingLabel="Se șterge…"
      onConfirm={remove}
      onClose={() => {
        setError(null);
        onClose();
      }}
    >
      <span {...replayMask}>{caseTitle(accident)}</span>: evenimentul, pașii și fișierele încărcate
      se șterg. După comunicarea evenimentului, dosarul nu se mai poate șterge.
    </ConfirmDialog>
  );
}

export function WorkAccidentNotFound() {
  const { clientId } = clientRoute.useParams();
  return (
    <NotFound
      testId="work-accident-not-found"
      title="Evenimentul nu a fost găsit"
      description="Nu există niciun eveniment cu acest identificator la acest client, sau a fost șters."
      action={
        <Button size="lg" asChild>
          <Link to="/clienti/$clientId/accidente-de-munca" params={{ clientId }}>
            Înapoi la accidentele de muncă
          </Link>
        </Button>
      }
    />
  );
}

export function WorkAccidentError({ error }: ErrorComponentProps) {
  return (
    <RouteError
      error={error}
      testId="work-accident-error"
      title="Evenimentul nu a putut fi încărcat"
      retryTestId="work-accident-retry"
      back={<WorkAccidentBack />}
    />
  );
}

export function WorkAccidentPending() {
  return (
    <div className="grid gap-5" aria-busy="true">
      <RecordHeaderPending back={<WorkAccidentBack />} />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

function WorkAccidentBack() {
  const { clientId } = clientRoute.useParams();
  return (
    <BackLink
      to="/clienti/$clientId/accidente-de-munca"
      params={{ clientId }}
      label="Înapoi la accidentele de muncă"
    />
  );
}
