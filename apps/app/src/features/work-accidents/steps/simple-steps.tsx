import type { WorkAccidentStepKey } from '@ssm-usor/contracts';

import {
  ComingSoon,
  StepActions,
  type StepBodyProps,
  StepDocument,
  StepSendings,
  StepText,
} from './step-parts';

const documentNames: Partial<Record<WorkAccidentStepKey, string>> = {
  commission_decision: 'Decizia de numire a comisiei',
  scene_note: 'Nota de constatare, cu semnătura angajatorului',
  scene_changes: 'Procesul-verbal al modificărilor, pentru semnătura angajatorului',
};

export function DocumentStep(props: StepBodyProps) {
  const name = documentNames[props.step.step];
  return (
    <>
      {name && <StepDocument name={name} />}
      <StepActions {...props} />
    </>
  );
}

export function MinorReportStep(props: StepBodyProps) {
  return (
    <>
      <StepText>Încarcă procesul-verbal la Probe, mai jos.</StepText>
      <StepActions {...props} />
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
  const dossier = props.step.step === 'dossier_to_itm' || props.step.step === 'dossier_rework';
  return (
    <>
      {dossier && <StepDocument name="Dosarul cu paginile numerotate și scrisoarea de însoțire" />}
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

export function StatementsStep() {
  return <ComingSoon>Declarațiile prin portal și pe hârtie vin în curând în aplicație.</ComingSoon>;
}

export function FiamStep(props: StepBodyProps) {
  return (
    <>
      <StepDocument name="FIAM" />
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

export function RegistersStep(props: StepBodyProps) {
  return (
    <>
      <ComingSoon>Registrele se completează în curând din dosare.</ComingSoon>
      <StepActions {...props} />
    </>
  );
}

export function MedicalDeclarationStep() {
  return <ComingSoon />;
}
