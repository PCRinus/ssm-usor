import { printedDate } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { CalendarCheck, CalendarPlus, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';

import { DateDialog, type DateDialogRequest } from '../date-dialog';
import { FiamDocument } from '../fiam/fiam-document';
import { caseFailure, useCaseActions } from '../use-case-actions';
import { VictimDialog } from '../victim-dialog';
import { eventDay } from '../work-accident-format';
import { caseDocumentTitles, incapacityOutcomeLabels } from '../work-accident-labels';
import { CaseDocumentLine } from './case-document-line';
import {
  type ReopenDate,
  StepActions,
  type StepBodyProps,
  StepSendings,
  StepText,
  type Trigger,
} from './step-parts';

type DateTexts = Pick<DateDialogRequest, 'title' | 'label' | 'testId'> & { saved: string };

function useTriggerDialog(props: StepBodyProps) {
  const actions = useCaseActions(props.accident);
  const [request, setRequest] = useState<DateDialogRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const failure = (cause: unknown) =>
    caseFailure(cause, 'Nu am putut salva data. Încearcă din nou.');

  function record(trigger: Trigger, texts: DateTexts, completes: boolean) {
    setRequest({
      ...texts,
      value: props.accident.triggers[trigger],
      min: eventDay(props.accident),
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

  async function clear(trigger: Trigger) {
    setError(null);
    try {
      await actions.triggers({ [trigger]: null });
      toast.success('Data a fost ștearsă.');
    } catch (cause) {
      setError(failure(cause));
    }
  }

  const dialog = <DateDialog request={request} onClose={() => setRequest(null)} />;
  return { record, clear, error, setRequest, dialog, actions, failure };
}

function RecordedDate({
  props,
  trigger,
  label,
  texts,
  dialog,
}: {
  props: StepBodyProps;
  trigger: Trigger;
  label: string;
  texts: DateTexts;
  dialog: ReturnType<typeof useTriggerDialog>;
}) {
  const value = props.accident.triggers[trigger];
  if (!value) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1"
      data-testid="work-accident-recorded-date"
      data-trigger={trigger}
    >
      <StepText>
        {label} {printedDate(value)}.
      </StepText>
      {!props.readOnly && (
        <span className="flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            data-testid="work-accident-date-change"
            aria-label={`Modifică: ${label.toLocaleLowerCase('ro')} ${printedDate(value)}`}
            onClick={() => dialog.record(trigger, texts, false)}
          >
            Modifică
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-testid="work-accident-date-clear"
            aria-label={`Șterge data: ${label.toLocaleLowerCase('ro')} ${printedDate(value)}`}
            onClick={() => void dialog.clear(trigger)}
          >
            Șterge data
          </Button>
        </span>
      )}
    </div>
  );
}

function DateError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-destructive" data-testid="work-accident-date-error">
      {error}
    </p>
  );
}

const investigationEnded: DateTexts = {
  title: 'Cercetarea s-a încheiat',
  label: 'Data încheierii',
  testId: 'work-accident-investigation-dialog',
  saved: 'Încheierea cercetării a fost salvată.',
};
const investigationReopen: ReopenDate = {
  trigger: 'investigationEndedOn',
  label: 'data încheierii cercetării',
};

export function InvestigationStep(props: StepBodyProps) {
  const { accident, step, readOnly, current } = props;
  const dates = useTriggerDialog(props);
  const done = step.state === 'done';
  return (
    <>
      <CaseDocumentLine
        accident={accident}
        readOnly={readOnly}
        typeKey="accident_investigation_report"
        name={caseDocumentTitles.accident_investigation_report}
      />
      <CaseDocumentLine
        accident={accident}
        readOnly={readOnly}
        typeKey="accident_dossier_index"
        name={caseDocumentTitles.accident_dossier_index}
      />
      {step.extendedDueOn && (
        <StepText>
          Termen prelungit până pe {printedDate(step.extendedDueOn)}
          {step.note ? `: ${step.note}` : '.'}
        </StepText>
      )}
      <RecordedDate
        props={props}
        trigger="investigationEndedOn"
        label="Cercetarea s-a încheiat pe"
        texts={investigationEnded}
        dialog={dates}
      />
      <DateError error={dates.error} />
      <StepActions {...props} completes={false} reopenDate={investigationReopen}>
        {!readOnly && !done && (
          <>
            <Button
              size="sm"
              variant={current ? 'default' : 'secondary'}
              data-testid="work-accident-investigation-ended"
              className="max-sm:w-full"
              onClick={() => dates.record('investigationEndedOn', investigationEnded, true)}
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
                dates.setRequest({
                  title: 'Prelungește cercetarea',
                  label: 'Noul termen',
                  value: step.extendedDueOn,
                  min: eventDay(accident),
                  future: true,
                  note: { label: 'Motivul sau aprobarea ITM', value: step.note },
                  testId: 'work-accident-extend-dialog',
                  failure: dates.failure,
                  save: async (date, note) => {
                    await dates.actions.step('investigation', { extendedDueOn: date, note });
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
      {dates.dialog}
    </>
  );
}

const approvalReceived: DateTexts = {
  title: 'Avizul ITM a venit',
  label: 'Data primirii',
  testId: 'work-accident-approval-dialog',
  saved: 'Data avizului a fost salvată.',
};
const dossierReturned: DateTexts = {
  title: 'Dosarul a fost returnat',
  label: 'Data returnării',
  testId: 'work-accident-returned-dialog',
  saved: 'Data returnării a fost salvată.',
};

export function ItmApprovalStep(props: StepBodyProps) {
  const { step, readOnly, current } = props;
  const dates = useTriggerDialog(props);
  const done = step.state === 'done';
  return (
    <>
      <RecordedDate
        props={props}
        trigger="dossierReturnedOn"
        label="Dosarul a fost returnat pe"
        texts={dossierReturned}
        dialog={dates}
      />
      <RecordedDate
        props={props}
        trigger="itmApprovalReceivedOn"
        label="Avizul a fost primit pe"
        texts={approvalReceived}
        dialog={dates}
      />
      <DateError error={dates.error} />
      <StepSendings {...props} />
      <StepActions
        {...props}
        completes={false}
        reopenDate={{ trigger: 'itmApprovalReceivedOn', label: 'data primirii avizului' }}
      >
        {!readOnly && !done && (
          <>
            <Button
              size="sm"
              variant={current ? 'default' : 'secondary'}
              data-testid="work-accident-approval-received"
              className="max-sm:w-full"
              onClick={() => dates.record('itmApprovalReceivedOn', approvalReceived, true)}
            >
              <CalendarCheck aria-hidden="true" />
              Avizul a venit
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-dossier-returned"
              className="max-sm:w-full"
              onClick={() => dates.record('dossierReturnedOn', dossierReturned, false)}
            >
              <Undo2 aria-hidden="true" />
              Dosarul a fost returnat
            </Button>
          </>
        )}
      </StepActions>
      {dates.dialog}
    </>
  );
}

const reportReceived: DateTexts = {
  title: 'Procesul-verbal ITM a venit',
  label: 'Data primirii',
  testId: 'work-accident-report-dialog',
  saved: 'Data procesului-verbal a fost salvată.',
};

export function ItmReportStep(props: StepBodyProps) {
  const { step, readOnly, current } = props;
  const dates = useTriggerDialog(props);
  return (
    <>
      <StepText>Încarcă copia procesului-verbal la Probe, mai jos.</StepText>
      <RecordedDate
        props={props}
        trigger="itmReportReceivedOn"
        label="Procesul-verbal a fost primit pe"
        texts={reportReceived}
        dialog={dates}
      />
      <DateError error={dates.error} />
      <StepActions
        {...props}
        completes={false}
        reopenDate={{ trigger: 'itmReportReceivedOn', label: 'data primirii procesului-verbal' }}
      >
        {!readOnly && step.state !== 'done' && (
          <Button
            size="sm"
            variant={current ? 'default' : 'secondary'}
            data-testid="work-accident-report-received"
            className="max-sm:w-full"
            onClick={() => dates.record('itmReportReceivedOn', reportReceived, true)}
          >
            <CalendarCheck aria-hidden="true" />
            Procesul-verbal a venit
          </Button>
        )}
      </StepActions>
      {dates.dialog}
    </>
  );
}

export function FiamAnnexStep(props: StepBodyProps) {
  const { accident, step, readOnly } = props;
  const [editing, setEditing] = useState(false);
  const victim = accident.victims.find(({ id }) => id === step.victimId);
  if (!victim) return null;
  const periods = victim.incapacityPeriods;
  return (
    <>
      <FiamDocument kind="annex" accident={accident} victim={victim} readOnly={readOnly} />
      {periods.length > 0 && (
        <ul className="grid gap-1 text-sm" data-testid="work-accident-incapacity" {...replayMask}>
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
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'}>
        {!readOnly && (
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
        )}
      </StepActions>
      <VictimDialog
        accident={accident}
        victim={editing ? victim : null}
        onClose={() => setEditing(false)}
      />
    </>
  );
}
