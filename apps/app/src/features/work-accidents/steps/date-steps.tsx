import { printedDate } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { CalendarCheck, CalendarPlus, Undo2 } from 'lucide-react';
import { useState } from 'react';

import type { UpdateWorkAccidentTriggersRequest } from '@/api/generated/api';

import { DateDialog, type DateDialogRequest } from '../date-dialog';
import { caseFailure, useCaseActions } from '../use-case-actions';
import { VictimDialog } from '../victim-dialog';
import { incapacityOutcomeLabels } from '../work-accident-labels';
import {
  StepActions,
  type StepBodyProps,
  StepDocument,
  StepSendings,
  StepText,
} from './step-parts';

type Trigger = keyof UpdateWorkAccidentTriggersRequest;

function useTriggerDialog(props: StepBodyProps) {
  const actions = useCaseActions(props.accident);
  const [request, setRequest] = useState<DateDialogRequest | null>(null);
  const failure = (cause: unknown) =>
    caseFailure(cause, 'Nu am putut salva data. Încearcă din nou.');

  function record(
    trigger: Trigger,
    texts: Pick<DateDialogRequest, 'title' | 'label' | 'testId'> & { saved: string },
    completes: boolean
  ) {
    setRequest({
      ...texts,
      value: props.accident.triggers[trigger],
      failure,
      save: async (date) => {
        await actions.triggers({ [trigger]: date });
        if (completes && props.step.state !== 'done') {
          await actions.step(props.step.step, { completed: true });
        }
        toast.success(texts.saved);
      },
    });
  }

  const dialog = <DateDialog request={request} onClose={() => setRequest(null)} />;
  return { record, setRequest, dialog, actions, failure };
}

function RecordedDate({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <StepText>
      {label} {printedDate(value)}.
    </StepText>
  );
}

export function InvestigationStep(props: StepBodyProps) {
  const { accident, step, readOnly, current } = props;
  const { record, setRequest, dialog, actions, failure } = useTriggerDialog(props);
  const done = step.state === 'done';
  return (
    <>
      <StepDocument name="Procesul-verbal de cercetare" />
      <StepDocument name="Opisul dosarului" />
      {step.extendedDueOn && (
        <StepText>
          Termen prelungit până pe {printedDate(step.extendedDueOn)}
          {step.note ? `: ${step.note}` : '.'}
        </StepText>
      )}
      <RecordedDate
        label="Cercetarea s-a încheiat pe"
        value={accident.triggers.investigationEndedOn}
      />
      <StepActions {...props} completes={false}>
        {!readOnly && !done && (
          <>
            <Button
              size="sm"
              variant={current ? 'default' : 'secondary'}
              data-testid="work-accident-investigation-ended"
              className="max-sm:w-full"
              onClick={() =>
                record(
                  'investigationEndedOn',
                  {
                    title: 'Cercetarea s-a încheiat',
                    label: 'Data încheierii',
                    testId: 'work-accident-investigation-dialog',
                    saved: 'Încheierea cercetării a fost salvată.',
                  },
                  true
                )
              }
            >
              <CalendarCheck aria-hidden="true" />
              Cercetarea s-a încheiat
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-extend"
              className="max-sm:w-full"
              onClick={() =>
                setRequest({
                  title: 'Prelungește cercetarea',
                  description: 'Prelungirea se cere în scris la ITM, înainte de termen.',
                  label: 'Noul termen',
                  value: step.extendedDueOn,
                  future: true,
                  note: { label: 'Motivul sau aprobarea ITM', value: step.note },
                  testId: 'work-accident-extend-dialog',
                  failure,
                  save: async (date, note) => {
                    await actions.step('investigation', { extendedDueOn: date, note });
                    toast.success('Noul termen a fost salvat.');
                  },
                })
              }
            >
              <CalendarPlus aria-hidden="true" />
              Prelungește termenul
            </Button>
          </>
        )}
      </StepActions>
      {dialog}
    </>
  );
}

export function ItmApprovalStep(props: StepBodyProps) {
  const { accident, step, readOnly, current } = props;
  const { record, dialog } = useTriggerDialog(props);
  const done = step.state === 'done';
  return (
    <>
      <RecordedDate
        label="Dosarul a fost returnat pe"
        value={accident.triggers.dossierReturnedOn}
      />
      <RecordedDate
        label="Avizul a fost primit pe"
        value={accident.triggers.itmApprovalReceivedOn}
      />
      <StepSendings {...props} />
      <StepActions {...props} completes={false}>
        {!readOnly && !done && (
          <>
            <Button
              size="sm"
              variant={current ? 'default' : 'secondary'}
              data-testid="work-accident-approval-received"
              className="max-sm:w-full"
              onClick={() =>
                record(
                  'itmApprovalReceivedOn',
                  {
                    title: 'Avizul ITM a venit',
                    label: 'Data primirii',
                    testId: 'work-accident-approval-dialog',
                    saved: 'Data avizului a fost salvată.',
                  },
                  true
                )
              }
            >
              <CalendarCheck aria-hidden="true" />
              Avizul a venit
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-dossier-returned"
              className="max-sm:w-full"
              onClick={() =>
                record(
                  'dossierReturnedOn',
                  {
                    title: 'Dosarul a fost returnat',
                    label: 'Data returnării',
                    testId: 'work-accident-returned-dialog',
                    saved: 'Data returnării a fost salvată.',
                  },
                  false
                )
              }
            >
              <Undo2 aria-hidden="true" />
              Dosarul a fost returnat
            </Button>
          </>
        )}
      </StepActions>
      {dialog}
    </>
  );
}

export function ItmReportStep(props: StepBodyProps) {
  const { accident, step, readOnly, current } = props;
  const { record, dialog } = useTriggerDialog(props);
  return (
    <>
      <StepText>Încarcă copia procesului-verbal la Probe, mai jos.</StepText>
      <RecordedDate
        label="Procesul-verbal a fost primit pe"
        value={accident.triggers.itmReportReceivedOn}
      />
      <StepActions {...props} completes={false}>
        {!readOnly && step.state !== 'done' && (
          <Button
            size="sm"
            variant={current ? 'default' : 'secondary'}
            data-testid="work-accident-report-received"
            className="max-sm:w-full"
            onClick={() =>
              record(
                'itmReportReceivedOn',
                {
                  title: 'Procesul-verbal ITM a venit',
                  label: 'Data primirii',
                  testId: 'work-accident-report-dialog',
                  saved: 'Data procesului-verbal a fost salvată.',
                },
                true
              )
            }
          >
            <CalendarCheck aria-hidden="true" />
            Procesul-verbal a venit
          </Button>
        )}
      </StepActions>
      {dialog}
    </>
  );
}

export function FiamAnnexStep({ accident, step, readOnly }: StepBodyProps) {
  const [editing, setEditing] = useState(false);
  const victim = accident.victims.find(({ id }) => id === step.victimId);
  if (!victim) return null;
  const periods = victim.incapacityPeriods;
  return (
    <>
      <StepDocument name="Anexa FIAM" />
      {periods.length > 0 && (
        <ul className="grid gap-1 text-sm" data-testid="work-accident-incapacity">
          {periods.map((period) => (
            <li key={period.startedOn}>
              Incapacitate din {printedDate(period.startedOn)}
              {period.endedOn
                ? ` până pe ${printedDate(period.endedOn)}${
                    period.outcome
                      ? `, ${incapacityOutcomeLabels[period.outcome].toLocaleLowerCase('ro')}`
                      : ''
                  }`
                : ', încă în curs'}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div>
          <Button
            size="sm"
            variant="secondary"
            data-testid="work-accident-incapacity-edit"
            className="max-sm:w-full"
            onClick={() => setEditing(true)}
          >
            <CalendarCheck aria-hidden="true" />
            Înregistrează încheierea incapacității
          </Button>
        </div>
      )}
      <VictimDialog
        accident={accident}
        victim={editing ? victim : null}
        onClose={() => setEditing(false)}
      />
    </>
  );
}
