import { printedDate } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Check, FileText, RotateCcw, Send } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import type {
  UpdateWorkAccidentTriggersRequest,
  WorkAccidentCaseResponse,
  WorkAccidentCaseResponseCaseStepsItem,
} from '@/api/generated/api';
import { replayMask } from '@/app/observability/replay-masking';
import { ConfirmDialog } from '@/components/confirm-dialog';

import type { CaseItm } from '../case-itm';
import { SendingDialog } from '../sending-dialog';
import { caseFailure, useCaseActions } from '../use-case-actions';
import { answerLabels, channelLabels } from '../work-accident-labels';

export type AccidentCase = WorkAccidentCaseResponse['case'];
export type AccidentStep = WorkAccidentCaseResponseCaseStepsItem;
export type Trigger = keyof UpdateWorkAccidentTriggersRequest;

export type StepBodyProps = {
  accident: AccidentCase;
  step: AccidentStep;
  readOnly: boolean;
  // The step the case waits on; its action is the page's main one.
  current: boolean;
  // The ITM of the county where the event happened, or the seat's when the place has none.
  itm: CaseItm | null;
  // Null unless the client's seat lies in another county than the place.
  seatItm: CaseItm | null;
  itmFromSeat: boolean;
};

export function StepText({ children }: { children: ReactNode }) {
  return <p className="max-w-[68ch] text-sm text-muted-foreground">{children}</p>;
}

export function StepDocument({ name }: { name: string }) {
  return (
    <div
      data-testid="work-accident-step-document"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
    >
      <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">{name}</span>
      <span className="text-muted-foreground">în curând</span>
    </div>
  );
}

export function ComingSoon({ children }: { children?: ReactNode }) {
  return (
    <p data-testid="work-accident-step-coming-soon" className="text-sm text-muted-foreground">
      {children ?? 'Acest pas vine în curând în aplicație.'}
    </p>
  );
}

export function StepSendings({ accident, step }: Pick<StepBodyProps, 'accident' | 'step'>) {
  const sendings = accident.sendings.filter(
    (sending) => sending.step === step.step && sending.victimId === step.victimId
  );
  if (sendings.length === 0) return null;
  return (
    <ul className="grid gap-1 text-sm" data-testid="work-accident-step-sendings" {...replayMask}>
      {sendings.map((sending) => (
        <li key={sending.id}>
          Trimis pe {printedDate(sending.sentOn)} la {sending.recipient},{' '}
          {channelLabels[sending.channel].toLocaleLowerCase('ro')}
          {sending.registrationNumber && `, nr. ${sending.registrationNumber}`}
          {sending.answer && ` · ${answerLabels[sending.answer]}`}
        </li>
      ))}
    </ul>
  );
}

// `label` reads inside a sentence: „data încheierii cercetării”.
export type ReopenDate = { trigger: Trigger; label: string };

export function StepActions({
  accident,
  step,
  readOnly,
  current,
  recipient,
  completes = true,
  reopenDate,
  children,
}: Pick<StepBodyProps, 'accident' | 'step' | 'readOnly' | 'current'> & {
  // Given for a step that sends something, as the sending's default recipient.
  recipient?: string;
  // False where one of `children` completes the step along with the date it records.
  completes?: boolean;
  // The date that completed the step, which reopening offers to clear.
  reopenDate?: ReopenDate;
  children?: ReactNode;
}) {
  const actions = useCaseActions(accident);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reopening, setReopening] = useState(false);
  if (readOnly) return null;
  const done = step.state === 'done';
  const recordedDate = reopenDate ? accident.triggers[reopenDate.trigger] : null;

  async function complete(completed: boolean) {
    setBusy(true);
    setError(null);
    try {
      await actions.step(step.step, {
        completed,
        ...(step.victimId ? { victimId: step.victimId } : {}),
      });
      toast.success(completed ? 'Pasul e marcat ca făcut.' : 'Pasul a fost redeschis.');
    } catch (cause) {
      setError(caseFailure(cause, 'Nu am putut salva pasul. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {children}
        {!done && recipient !== undefined && (
          <Button
            size="sm"
            variant={current ? 'default' : 'secondary'}
            data-testid="work-accident-step-send"
            className="max-sm:w-full"
            disabled={busy}
            onClick={() => setSending(true)}
          >
            <Send aria-hidden="true" />
            Înregistrează trimiterea
          </Button>
        )}
        {done ? (
          <Button
            size="sm"
            variant="secondary"
            data-testid="work-accident-step-reopen"
            className="max-sm:w-full"
            disabled={busy}
            onClick={() => (recordedDate ? setReopening(true) : void complete(false))}
          >
            <RotateCcw aria-hidden="true" />
            Redeschide pasul
          </Button>
        ) : (
          completes && (
            <Button
              size="sm"
              variant={current && recipient === undefined ? 'default' : 'secondary'}
              data-testid="work-accident-step-done"
              className="max-sm:w-full"
              disabled={busy}
              onClick={() => void complete(true)}
            >
              <Check aria-hidden="true" />
              Marchează ca făcut
            </Button>
          )
        )}
      </div>
      {error && (
        <Notice variant="destructive" data-testid="work-accident-step-error">
          {error}
        </Notice>
      )}
      {recipient !== undefined && (
        <SendingDialog
          open={sending}
          accident={accident}
          step={step}
          recipient={recipient}
          onClose={() => setSending(false)}
        />
      )}
      {reopenDate && recordedDate && (
        <ReopenDialog
          open={reopening}
          accident={accident}
          step={step}
          date={{ ...reopenDate, value: recordedDate }}
          onClose={() => setReopening(false)}
        />
      )}
    </div>
  );
}

function ReopenDialog({
  open,
  accident,
  step,
  date,
  onClose,
}: {
  open: boolean;
  accident: AccidentCase;
  step: AccidentStep;
  date: ReopenDate & { value: string };
  onClose: () => void;
}) {
  const actions = useCaseActions(accident);
  const [clear, setClear] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reopen() {
    setError(null);
    try {
      if (clear) await actions.triggers({ [date.trigger]: null });
      await actions.step(step.step, {
        completed: false,
        ...(step.victimId ? { victimId: step.victimId } : {}),
      });
      toast.success('Pasul a fost redeschis.');
      onClose();
    } catch (cause) {
      setError(caseFailure(cause, 'Nu am putut redeschide pasul. Încearcă din nou.'));
    }
  }

  return (
    <ConfirmDialog
      open={open}
      testId="work-accident-reopen"
      title="Redeschizi pasul?"
      confirmLabel="Redeschide pasul"
      pendingLabel="Se salvează…"
      error={error}
      onConfirm={reopen}
      onClose={() => {
        setClear(false);
        setError(null);
        onClose();
      }}
    >
      <span className="flex items-start gap-2">
        <Checkbox
          id="work-accident-reopen-clear"
          data-testid="work-accident-reopen-clear"
          checked={clear}
          onCheckedChange={(checked) => setClear(checked === true)}
        />
        <Label htmlFor="work-accident-reopen-clear" className="font-normal">
          Șterge și {date.label}, {printedDate(date.value)}
        </Label>
      </span>
    </ConfirmDialog>
  );
}
