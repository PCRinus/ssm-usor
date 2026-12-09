import { hasWorkAccidentDossier, type WorkAccidentStepKey } from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';

import { documentRowLink } from '@/features/documents/document-sets';

import type { GeneratedType } from '../case-documents';
import { CommissionBlock } from '../commission-block';
import { StepEvidence } from '../evidence-section';
import { FiamDocument } from '../fiam/fiam-document';
import { MedicalDeclaration } from '../statements/medical-declaration';
import { StatementsStepBody } from '../statements/statements-step';
import { caseDocumentTitles } from '../work-accident-labels';
import { CaseDocumentLine } from './case-document-line';
import { DossierPanel } from './dossier-panel';
import { StepActions, type StepBodyProps, StepSendings, StepText } from './step-parts';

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
    hasWorkAccidentDossier(props.accident) &&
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
      route={props.accident.route}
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

const registerStateText = {
  ready: 'Rândurile dosarului vor apărea la următoarea generare a documentului 7.1.',
  included: 'Documentul 7.1 include rândurile dosarului.',
  outdated: 'Documentul 7.1 are date anterioare. Regenerează-l pentru a actualiza registrele.',
};

export function RegistersStep(props: StepBodyProps) {
  const { accident } = props;
  const state = accident.registerState ?? 'pending';
  const waitsForClosing = accident.route === 'minor' || accident.kind === 'dangerous_incident';
  const pending = waitsForClosing
    ? 'Rândul va fi disponibil după închiderea dosarului ca înregistrat.'
    : 'Rândurile devin disponibile după ce înregistrezi avizarea FIAM de către ITM.';
  return (
    <>
      <StepText>{state === 'pending' ? pending : registerStateText[state]}</StepText>
      <p className="text-sm">
        <Link
          {...documentRowLink(accident.clientId, 'event_registers')}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Deschide documentul 7.1
        </Link>
      </p>
      <StepActions {...props} />
    </>
  );
}

export function MedicalDeclarationStep(props: StepBodyProps) {
  return (
    <>
      <StepEvidence {...props} purpose="medical_certificate" />
      <MedicalDeclaration
        accident={props.accident}
        readOnly={props.readOnly}
        current={props.current}
      />
    </>
  );
}
