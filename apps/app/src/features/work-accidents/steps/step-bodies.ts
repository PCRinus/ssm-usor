import type { WorkAccidentStepKey } from '@ssm-usor/contracts';
import type { ComponentType } from 'react';

import { CommunicationStep } from './communication-step';
import { FiamAnnexStep, InvestigationStep, ItmApprovalStep, ItmReportStep } from './date-steps';
import {
  DocumentStep,
  EvidenceStep,
  FiamStep,
  MedicalDeclarationStep,
  MinorReportStep,
  RegistersStep,
  SendingStep,
  StatementsStep,
} from './simple-steps';
import type { StepBodyProps } from './step-parts';

export const stepBodies = {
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
  inspector_documents: SendingStep,
  itm_report: ItmReportStep,
  minor_report: MinorReportStep,
  fiam: FiamStep,
  fiam_annex: FiamAnnexStep,
  registers: RegistersStep,
} satisfies Record<WorkAccidentStepKey, ComponentType<StepBodyProps>>;
