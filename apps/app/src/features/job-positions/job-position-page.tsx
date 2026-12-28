import { trainingIntervalLabel } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { type ErrorComponentProps, getRouteApi, Link } from '@tanstack/react-router';
import { useState } from 'react';

import {
  getGetJobPositionRiskEvaluationQueryKey,
  getGetRiskFactorSheetQueryKey,
  getListEquipmentQueryKey,
  getListJobPositionsQueryKey,
  getListPositionInstructionsQueryKey,
  useGetJobPositionRiskEvaluation,
  useGetRiskFactorSheet,
  useListEquipment,
  useListJobPositions,
  useListPositionInstructions,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { keepOpener, openedHere } from '@/app/opener';
import { NotFound, RouteError } from '@/app/route-states';
import { useScrollToHash } from '@/app/use-scroll-to-hash';
import { EditAction, Fact, FactList, SectionCard } from '@/components/section-card';
import { CurrentClientHeaderFact } from '@/features/clients/client-fact';
import { HeaderFact, RecordHeader } from '@/features/clients/record-header';
import { PositionInstructionsCard } from '@/features/instructions/position-instructions-card';
import { EquipmentCard } from '@/features/protective-equipment/equipment-card';
import { PositionRiskEvaluationCard } from '@/features/risk-evaluations/position-risk-evaluation-card';
import { RiskFactorSheetCard } from '@/features/risk-factor-sheets/risk-factor-sheet-card';

import { JobPositionBack } from './job-position-back';
import { JobPositionDialog } from './job-position-dialog';
import { isMissing, type JobPositionGap, jobPositionGaps } from './job-position-list';
import { JobPositionPending } from './job-position-pending';
import { employeeCountLabel, staffCategoryLabels } from './job-position-schema';
import { positionSections } from './position-sections';

const jobPositionRoute = getRouteApi('/_authenticated/clienti/$clientId/posturi/$jobPositionId');
const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

const sectionLinks = [
  { hash: positionSections.details, label: 'Postul', gap: null },
  { hash: positionSections.equipment, label: 'Echipament de protecție', gap: 'equipment' },
  { hash: positionSections.instructions, label: 'Instrucțiuni SSM', gap: 'instructions' },
  { hash: positionSections.fireInstructions, label: 'Instrucțiuni SU', gap: 'fireInstructions' },
  {
    hash: positionSections.riskEvaluation,
    label: 'Fișa de evaluare a riscurilor',
    gap: 'riskEvaluation',
  },
  {
    hash: positionSections.riskFactorSheet,
    label: 'Fișa pentru medicina muncii',
    gap: 'riskFactorSheet',
  },
] as const;

export function JobPositionPage() {
  const { clientId, jobPositionId } = jobPositionRoute.useParams();
  const readOnly = clientRoute.useLoaderData().client.archivedAt !== null;
  const { request, ready, key } = useApi();
  const enabled = ready;
  const positions = useListJobPositions(clientId, {
    request,
    query: { queryKey: key(getListJobPositionsQueryKey(clientId)), enabled },
  });
  // The cards below load these themselves; they are read here only to know when the page has
  // its final height, so a section named in the address is scrolled to where it ends up.
  const equipment = useListEquipment(clientId, jobPositionId, {
    request,
    query: { queryKey: key(getListEquipmentQueryKey(clientId, jobPositionId)), enabled },
  });
  const instructionsQuery = (domain: 'ssm' | 'su') => ({
    request,
    query: {
      queryKey: key(getListPositionInstructionsQueryKey(clientId, jobPositionId, { domain })),
      enabled,
    },
  });
  const instructions = useListPositionInstructions(
    clientId,
    jobPositionId,
    { domain: 'ssm' },
    instructionsQuery('ssm')
  );
  const fireInstructions = useListPositionInstructions(
    clientId,
    jobPositionId,
    { domain: 'su' },
    instructionsQuery('su')
  );
  const riskEvaluation = useGetJobPositionRiskEvaluation(clientId, jobPositionId, {
    request,
    query: {
      queryKey: key(getGetJobPositionRiskEvaluationQueryKey(clientId, jobPositionId)),
      enabled,
    },
  });
  const riskSheet = useGetRiskFactorSheet(clientId, jobPositionId, {
    request,
    query: { queryKey: key(getGetRiskFactorSheetQueryKey(clientId, jobPositionId)), enabled },
  });
  const [editing, setEditing] = useState(false);
  const position = positions.data?.items.find((item) => item.id === jobPositionId);
  useScrollToHash(
    Boolean(position) &&
      !equipment.isPending &&
      !instructions.isPending &&
      !fireInstructions.isPending &&
      !riskEvaluation.isPending &&
      !riskSheet.isPending
  );
  if (!position) return positions.data ? <JobPositionNotFound /> : <JobPositionPending />;

  const evaluation = riskEvaluation.data?.evaluation;
  const row = {
    position,
    evaluation: riskEvaluation.data
      ? evaluation
        ? {
            id: evaluation.id,
            factorCount: evaluation.factors.length,
            globalRiskLevel: evaluation.globalRiskLevel,
          }
        : null
      : undefined,
  };
  const firstMissing = jobPositionGaps.find((gap) => isMissing[gap](row));
  const known = (gap: JobPositionGap) => gap !== 'riskEvaluation' || row.evaluation !== undefined;

  return (
    <div data-testid="job-position-page" className="grid gap-5">
      <div className="grid gap-3">
        <RecordHeader
          back={<JobPositionBack />}
          title={position.name}
          facts={
            <>
              <CurrentClientHeaderFact />
              <HeaderFact label="Lucrători">
                <span className="tabular-nums" data-testid="job-position-header-employees">
                  {position.employeeCount}
                </span>
              </HeaderFact>
            </>
          }
        />
        <nav aria-label="Secțiunile postului">
          <ul className="flex flex-wrap gap-2">
            {sectionLinks.map(({ hash, label, gap }) => (
              <li key={hash}>
                <Button asChild variant="secondary" size="sm">
                  <Link
                    to="/clienti/$clientId/posturi/$jobPositionId"
                    state={keepOpener}
                    params={{ clientId, jobPositionId }}
                    hash={hash}
                    data-testid="job-position-section-link"
                  >
                    {!readOnly && gap && known(gap) && <SectionDot missing={isMissing[gap](row)} />}
                    {label}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <SectionCard
        id={positionSections.details}
        data-testid="job-position-details"
        title="Postul"
        action={
          !readOnly && (
            <EditAction data-testid="job-position-edit" onClick={() => setEditing(true)} />
          )
        }
      >
        <FactList className="lg:grid-cols-4">
          <Fact label="Categorie de personal">{staffCategoryLabels[position.staffCategory]}</Fact>
          <Fact label="Zona de lucru">{position.workZone}</Fact>
          <Fact label="Interval de instruire">
            {position.trainingIntervalMonths
              ? trainingIntervalLabel(position.trainingIntervalMonths)
              : 'Ca restul categoriei'}
          </Fact>
          <Fact label="Lucrători pe post">
            <Link
              to="/clienti/$clientId/angajati"
              params={{ clientId }}
              state={openedHere}
              className="hover:underline"
              data-testid="job-position-employees-link"
            >
              {employeeCountLabel(position.employeeCount)}
            </Link>
          </Fact>
          <Fact label="Activități desfășurate" wide>
            {position.activities && (
              <span className="whitespace-pre-line">{position.activities}</span>
            )}
          </Fact>
        </FactList>
      </SectionCard>
      <EquipmentCard
        id={positionSections.equipment}
        clientId={clientId}
        position={position}
        readOnly={readOnly}
        primary={firstMissing === 'equipment'}
      />
      <PositionInstructionsCard
        id={positionSections.instructions}
        domain="ssm"
        clientId={clientId}
        position={position}
        readOnly={readOnly}
        primary={firstMissing === 'instructions'}
      />
      <PositionInstructionsCard
        id={positionSections.fireInstructions}
        domain="su"
        clientId={clientId}
        position={position}
        readOnly={readOnly}
        primary={firstMissing === 'fireInstructions'}
      />
      <PositionRiskEvaluationCard
        id={positionSections.riskEvaluation}
        clientId={clientId}
        position={position}
        readOnly={readOnly}
        primary={firstMissing === 'riskEvaluation'}
      />
      <RiskFactorSheetCard
        id={positionSections.riskFactorSheet}
        clientId={clientId}
        position={position}
        readOnly={readOnly}
        primary={firstMissing === 'riskFactorSheet'}
      />
      <JobPositionDialog
        clientId={clientId}
        editing={editing ? position : null}
        onClose={() => setEditing(false)}
      />
    </div>
  );
}

function SectionDot({ missing }: { missing: boolean }) {
  return (
    <>
      <span
        aria-hidden="true"
        data-testid={missing ? 'job-position-section-missing' : 'job-position-section-done'}
        className={cn('size-2 rounded-full', missing ? 'bg-chart-3' : 'bg-success-foreground')}
      />
      <span className="sr-only">{missing ? 'De completat:' : 'Complet:'}</span>
    </>
  );
}

export function JobPositionNotFound() {
  const { clientId } = jobPositionRoute.useParams();
  return (
    <NotFound
      testId="job-position-not-found"
      title="Postul de lucru nu a fost găsit"
      description="Nu există niciun post cu acest identificator la acest client, sau a fost arhivat."
      action={
        <Button size="lg" asChild>
          <Link to="/clienti/$clientId/posturi" params={{ clientId }}>
            Înapoi la posturi
          </Link>
        </Button>
      }
    />
  );
}

export function JobPositionError({ error }: ErrorComponentProps) {
  return (
    <RouteError
      error={error}
      testId="job-position-error"
      title="Postul nu a putut fi încărcat"
      retryTestId="job-position-retry"
      explainForbidden
      back={<JobPositionBack />}
    />
  );
}
