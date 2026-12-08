import type { WorkAccidentStepKey } from '@ssm-usor/contracts';
import type { HelpTopic } from '@ssm-usor/help-topics/topics';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, ChevronDown } from 'lucide-react';
import { type ComponentType, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { HelpLink } from '@/components/help-link';
import { whiteBlock } from '@/components/page-spacing';

import { CommunicationStep } from './steps/communication-step';
import {
  FiamAnnexStep,
  InvestigationStep,
  ItmApprovalStep,
  ItmReportStep,
} from './steps/date-steps';
import {
  DocumentStep,
  EvidenceStep,
  FiamStep,
  InspectorDocumentsStep,
  MedicalDeclarationStep,
  MinorReportStep,
  RegistersStep,
  SendingStep,
  StatementsStep,
} from './steps/simple-steps';
import type { AccidentCase, AccidentStep, StepBodyProps } from './steps/step-parts';
import {
  type DeadlineTone,
  deadlineToneText,
  itmReportStepId,
  stepDeadline,
  stepKey,
  stepTitle,
} from './work-accident-format';
import { stepTitles } from './work-accident-labels';

type CaseItmProps = Pick<StepBodyProps, 'itm' | 'seatItm' | 'itmFromSeat'>;

const stepBodies = {
  medical_declaration: MedicalDeclarationStep,
  communication: CommunicationStep,
  commission_decision: DocumentStep,
  scene_note: DocumentStep,
  scene_changes: DocumentStep,
  statements: StatementsStep,
  evidence: EvidenceStep,
  investigation: InvestigationStep,
  dossier_to_itm: SendingStep,
  dossier_rework: SendingStep,
  itm_approval: ItmApprovalStep,
  inspector_documents: InspectorDocumentsStep,
  itm_report: ItmReportStep,
  minor_report: MinorReportStep,
  fiam: FiamStep,
  fiam_annex: FiamAnnexStep,
  registers: RegistersStep,
} satisfies Record<WorkAccidentStepKey, ComponentType<StepBodyProps>>;

const stepHelp: Record<AccidentStep['step'], HelpTopic> = {
  medical_declaration: 'accidente.certificat-medical',
  communication: 'accidente.comunicare',
  commission_decision: 'accidente.comisie',
  scene_note: 'accidente.nota-de-constatare',
  scene_changes: 'accidente.modificari-la-locul-evenimentului',
  statements: 'accidente.declaratii',
  evidence: 'accidente.probe',
  investigation: 'accidente.cercetarea-comisiei',
  dossier_to_itm: 'accidente.dosarul-trimis-la-itm',
  dossier_rework: 'accidente.dosarul-refacut',
  itm_approval: 'accidente.aviz-itm',
  inspector_documents: 'accidente.actele-cerute-de-inspector',
  itm_report: 'accidente.proces-verbal-itm',
  minor_report: 'accidente.proces-verbal-accident-usor',
  fiam: 'accidente.fiam',
  fiam_annex: 'accidente.anexa-fiam',
  registers: 'accidente.registre',
};

const markerTone: Record<DeadlineTone, string> = {
  done: 'bg-success text-success-foreground',
  late: 'bg-destructive-soft text-destructive',
  todo: 'bg-warning text-warning-foreground',
  plain: 'bg-secondary text-section-tab-foreground',
  quiet: 'bg-secondary text-section-tab-foreground',
};

export function CaseSteps({
  accident,
  readOnly,
  itms,
}: {
  accident: AccidentCase;
  readOnly: boolean;
  itms: CaseItmProps;
}) {
  const currentKey = accident.nextStep
    ? stepKey(accident.nextStep)
    : accident.ending === 'declaration_archived'
      ? 'medical_declaration:'
      : null;
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () =>
      new Set([
        ...(currentKey ? [currentKey] : []),
        ...(accident.start === 'medical_certificate' ? ['medical_declaration:'] : []),
      ])
  );
  const [shownCurrent, setShownCurrent] = useState(currentKey);
  if (currentKey !== shownCurrent) {
    setShownCurrent(currentKey);
    setOpened((previous) => {
      const next = new Set(previous);
      if (shownCurrent) next.delete(shownCurrent);
      if (currentKey) next.add(currentKey);
      return next;
    });
  }
  const toggle = (key: string) =>
    setOpened((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <ol className={cn(whiteBlock, 'px-4 py-1 sm:px-6')} data-testid="work-accident-steps">
      {accident.steps.map((step, index) => {
        const key = stepKey(step);
        return (
          <StepItem
            key={key}
            number={index + 1}
            accident={accident}
            step={step}
            current={key === currentKey}
            open={opened.has(key)}
            onToggle={() => toggle(key)}
            readOnly={readOnly}
            itms={itms}
          />
        );
      })}
    </ol>
  );
}

function StepItem({
  number,
  accident,
  step,
  current,
  open,
  onToggle,
  readOnly,
  itms,
}: {
  number: number;
  accident: AccidentCase;
  step: AccidentStep;
  current: boolean;
  open: boolean;
  onToggle: () => void;
  readOnly: boolean;
  itms: CaseItmProps;
}) {
  const deadline = stepDeadline(step, accident.route);
  const Body = stepBodies[step.step];
  const bodyId = `work-accident-step-${stepKey(step).replace(':', '-')}`;
  return (
    <li
      data-testid="work-accident-step"
      data-step={step.step}
      data-state={step.state}
      data-current={current || undefined}
      className="border-t border-row-rule py-1 first:border-t-0"
    >
      <div className="flex items-start gap-2">
        <button
          id={step.step === 'itm_report' ? itmReportStepId : undefined}
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          data-testid="work-accident-step-toggle"
          onClick={onToggle}
          className="grid min-h-11 min-w-0 flex-1 grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-sm py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-4"
        >
          <span
            aria-hidden="true"
            className={cn(
              'grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums',
              current || step.state === 'done' || step.state === 'overdue'
                ? markerTone[deadline.tone]
                : markerTone.plain
            )}
          >
            {step.state === 'done' ? <Check className="size-4" /> : number}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'min-w-0 wrap-anywhere',
                current ? 'text-base font-semibold' : 'text-sm font-medium'
              )}
              {...replayMask}
            >
              {step.state === 'done' && <span className="sr-only">Făcut: </span>}
              {stepTitle(step, accident.victims, accident)}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform',
                open && 'rotate-180'
              )}
            />
          </span>
          {deadline.text && (
            <span
              data-testid="work-accident-step-deadline"
              data-tone={deadline.tone}
              className={cn(
                'col-start-2 text-[0.8125rem] sm:col-start-3 sm:text-right',
                deadlineToneText[deadline.tone],
                deadline.tone === 'todo' && !current && 'text-muted-foreground'
              )}
            >
              {deadline.text}
            </span>
          )}
        </button>
        <HelpLink
          topic={stepHelp[step.step]}
          label={`Ajutor: ${stepTitles[step.step]}`}
          className="mt-3"
        />
      </div>
      {open && (
        <div id={bodyId} className="mt-2 grid min-w-0 gap-3 pb-3 sm:ml-12">
          <Body accident={accident} step={step} readOnly={readOnly} current={current} {...itms} />
        </div>
      )}
    </li>
  );
}
