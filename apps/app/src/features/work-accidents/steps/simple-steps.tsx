import type { WorkAccidentStepKey } from '@ssm-usor/contracts';

import type { GeneratedType } from '../case-documents';
import { CommissionBlock } from '../commission-block';
import { StepEvidence } from '../evidence-section';
import { FiamDocument } from '../fiam/fiam-document';
import { StatementsStepBody } from '../statements/statements-step';
import { caseDocumentTitles } from '../work-accident-labels';
import { CaseDocumentLine } from './case-document-line';
import { DossierPanel } from './dossier-panel';
import { ComingSoon, StepActions, type StepBodyProps, StepSendings, StepText } from './step-parts';

const stepDocuments = {
  commission_decision: {
    typeKey: 'accident_commission_appointment',
    name: caseDocumentTitles.accident_commission_appointment,
  },
  scene_note: {
    typeKey: 'accident_scene_note',
    name: 'Nota de constatare, cu semnătura angajatorului',
  },
  scene_changes: {
    typeKey: 'accident_scene_changes',
    name: 'Procesul-verbal al modificărilor, pentru semnătura angajatorului',
  },
} as const satisfies Partial<Record<WorkAccidentStepKey, { typeKey: GeneratedType; name: string }>>;

export function DocumentStep(props: StepBodyProps) {
  const document = stepDocuments[props.step.step as keyof typeof stepDocuments] ?? null;
  return (
    <>
      {props.step.step === 'commission_decision' && (
        <CommissionBlock accident={props.accident} readOnly={props.readOnly} />
      )}
      {document && (
        <CaseDocumentLine
          accident={props.accident}
          readOnly={props.readOnly}
          typeKey={document.typeKey}
          name={document.name}
        />
      )}
      <StepActions {...props} />
    </>
  );
}

export function MinorReportStep(props: StepBodyProps) {
  return <StepEvidence {...props} purpose="minor_report" />;
}

export function InspectorDocumentsStep(props: StepBodyProps) {
  return (
    <>
      {props.accident.victims.some(({ consequence }) => consequence === 'death') && (
        <StepText>În caz de deces, fișele de instruire se predau în original.</StepText>
      )}
      <StepEvidence {...props} purpose="inspector_document" />
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

export function EvidenceStep(props: StepBodyProps) {
  const count = props.accident.files.length;
  return (
    <>
      <StepText>
        {count === 0
          ? 'Fotografiile, schița și actele lucrătorului se încarcă la Probe, mai jos.'
          : `${count === 1 ? 'Un fișier încărcat' : `${count} fișiere încărcate`} la Probe, mai jos.`}
      </StepText>
      <StepActions {...props} />
    </>
  );
}

export function SendingStep(props: StepBodyProps) {
  const dossier =
    props.accident.route === 'commission' &&
    (props.step.step === 'dossier_to_itm' || props.step.step === 'dossier_rework');
  return (
    <>
      {dossier && <DossierPanel accident={props.accident} readOnly={props.readOnly} />}
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

export function StatementsStep(props: StepBodyProps) {
  return (
    <StatementsStepBody
      clientId={props.accident.clientId}
      caseId={props.accident.id}
      readOnly={props.readOnly}
      current={props.current}
      actions={(holdsMain) => <StepActions {...props} current={props.current && !holdsMain} />}
    />
  );
}

export function FiamStep(props: StepBodyProps) {
  const victim = props.accident.victims.find(({ id }) => id === props.step.victimId);
  return (
    <>
      {victim && (
        <FiamDocument
          kind="form"
          accident={props.accident}
          victim={victim}
          readOnly={props.readOnly}
        />
      )}
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

export function RegistersStep(props: StepBodyProps) {
  const manual = props.accident.route === 'minor' || props.accident.kind === 'dangerous_incident';
  return (
    <>
      {!manual && <ComingSoon>Registrele se completează în curând din dosare.</ComingSoon>}
      <StepActions {...props} />
    </>
  );
}

export function MedicalDeclarationStep(props: StepBodyProps) {
  return (
    <>
      {props.step.state !== 'done' && <ComingSoon>În curând</ComingSoon>}
      <StepEvidence {...props} purpose="medical_certificate" />
    </>
  );
}
