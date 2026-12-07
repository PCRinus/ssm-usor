import { printedDate } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Check, FileText, RotateCcw, Send } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import type {
  WorkAccidentCaseResponse,
  WorkAccidentCaseResponseCaseStepsItem,
} from '@/api/generated/api';

import type { CaseItm } from '../case-itm';
import { SendingDialog } from '../sending-dialog';
import { caseFailure, useCaseActions } from '../use-case-actions';
import { answerLabels, channelLabels } from '../work-accident-labels';

export type AccidentCase = WorkAccidentCaseResponse['case'];
export type AccidentStep = WorkAccidentCaseResponseCaseStepsItem;

export type StepBodyProps = {
  accident: AccidentCase;
  step: AccidentStep;
  readOnly: boolean;
  // The step the case waits on; its action is the page's main one.
  current: boolean;
  // Picked by the client's county; null while the client has no county.
  itm: CaseItm | null;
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
    <ul className="grid gap-1 text-sm" data-testid="work-accident-step-sendings">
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

export function StepActions({
  accident,
  step,
  readOnly,
  current,
  recipient,
  completes = true,
  children,
}: Pick<StepBodyProps, 'accident' | 'step' | 'readOnly' | 'current'> & {
  // Given for a step that sends something, as the sending's default recipient.
  recipient?: string;
  // False where one of `children` completes the step along with the date it records.
  completes?: boolean;
  children?: ReactNode;
}) {
  const actions = useCaseActions(accident);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  if (readOnly) return null;
  const done = step.state === 'done';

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
            onClick={() => void complete(false)}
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
    </div>
  );
}
