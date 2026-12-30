import {
  inMinutesRange,
  isSupplementaryTrainingReasonOf,
  minutesRange,
  supplementaryTrainingReasons,
  trainingDomains,
  trainingPhases,
  trainingSources,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type {
  TrainingProposal,
  TrainingRequest,
  TrainingResponseTraining,
} from '@/api/generated/api';
import type { IssueTarget } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

const optionalPersonText = z.string().trim().max(160, 'Cel mult 160 de caractere.');

export const trainingFormSchema = z
  .object({
    domain: z.enum(trainingDomains),
    phase: z.enum(trainingPhases),
    heldOn: z
      .string()
      .min(1, 'Alege ziua instruirii.')
      .refine((day) => day <= todayIso(), 'O instruire se înregistrează după ce a avut loc.'),
    source: z.enum(trainingSources),
    jobPositionId: z.string(),
    employeeIds: z.array(z.string()).min(1, 'Alege cel puțin un participant.'),
    durationMinutes: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || (/^\d+$/.test(value) && inMinutesRange(Number(value))),
        `Durata este un număr întreg de minute, între ${minutesRange.min} și ${minutesRange.max}.`
      ),
    material: z.string().trim().max(4000, 'Materialul are cel mult 4000 de caractere.'),
    trainerName: optionalPersonText,
    trainerJobTitle: optionalPersonText,
    verifierName: optionalPersonText,
    verifierJobTitle: optionalPersonText,
    supplementaryReason: z.union([z.literal(''), z.enum(supplementaryTrainingReasons)]),
    admittedOn: z.string(),
    admittedByName: optionalPersonText,
    admittedByJobTitle: optionalPersonText,
    notes: z.string().trim().max(2000, 'Observațiile au cel mult 2000 de caractere.'),
    themesRevisionId: z.string().nullable(),
    // An account id, or empty for a slot signed on paper.
    trainerSignerId: z.string(),
    verifierSignerId: z.string(),
    admitterSignerId: z.string(),
  })
  .superRefine((values, ctx) => {
    const issue = (path: keyof typeof values, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    // A training from paper holds what its sheet writes (ADR 042); one held in the app names all.
    if (values.source === 'app') {
      if (!values.durationMinutes.trim())
        issue('durationMinutes', 'Completează durata, în minute.');
      if (!values.material.trim()) issue('material', 'Completează materialul predat.');
      if (!values.trainerName.trim()) issue('trainerName', 'Completează numele instructorului.');
      if (!values.trainerJobTitle.trim()) {
        issue('trainerJobTitle', 'Completează funcția instructorului.');
      }
    }
    if (values.phase !== 'introductory_general' && !values.jobPositionId) {
      issue('jobPositionId', 'Alege postul: de el depind participanții și materialul propus.');
    }
    if (
      values.phase === 'supplementary' &&
      !isSupplementaryTrainingReasonOf(values.domain, values.supplementaryReason)
    ) {
      issue('supplementaryReason', 'Alege motivul instruirii suplimentare.');
    }
    if (values.domain === 'ssm') {
      const name = values.verifierName.trim();
      const jobTitle = values.verifierJobTitle.trim();
      if (jobTitle && !name) issue('verifierName', 'Completează numele celui care verifică.');
      if (name && !jobTitle) issue('verifierJobTitle', 'Completează funcția celui care verifică.');
    }
    if (values.phase === 'workplace') {
      const filled = [
        values.admittedOn,
        values.admittedByName.trim(),
        values.admittedByJobTitle.trim(),
      ];
      if (filled.some(Boolean)) {
        if (!values.admittedOn) issue('admittedOn', 'Alege ziua admiterii la lucru.');
        if (!filled[1]) issue('admittedByName', 'Completează cine admite la lucru.');
        if (!filled[2]) issue('admittedByJobTitle', 'Completează funcția celui care admite.');
      }
    }
  });

export type TrainingFormValues = z.infer<typeof trainingFormSchema>;

export const signerFields = ['trainerSignerId', 'verifierSignerId', 'admitterSignerId'] as const;

export type SignerField = (typeof signerFields)[number];

export type SlotNameField = 'trainerName' | 'verifierName' | 'admittedByName';

export const signerOfName: Record<SlotNameField, SignerField> = {
  trainerName: 'trainerSignerId',
  verifierName: 'verifierSignerId',
  admittedByName: 'admitterSignerId',
};

export const emptySigners: Pick<TrainingFormValues, SignerField> = {
  trainerSignerId: '',
  verifierSignerId: '',
  admitterSignerId: '',
};

export const proposedFields = [
  'durationMinutes',
  'material',
  'trainerName',
  'trainerJobTitle',
  'verifierName',
  'verifierJobTitle',
  'admittedOn',
  'admittedByName',
  'admittedByJobTitle',
] as const satisfies readonly (keyof TrainingFormValues)[];

export type ProposedField = (typeof proposedFields)[number];

export function proposedValues(
  proposal: TrainingProposal,
  heldOn: string
): Record<ProposedField, string> {
  return {
    durationMinutes: proposal.durationMinutes === null ? '' : String(proposal.durationMinutes),
    material: proposal.material ?? '',
    trainerName: proposal.trainer?.name ?? '',
    trainerJobTitle: proposal.trainer?.jobTitle ?? '',
    verifierName: proposal.verifier?.name ?? '',
    verifierJobTitle: proposal.verifier?.jobTitle ?? '',
    admittedOn: proposal.admittedBy ? heldOn : '',
    admittedByName: proposal.admittedBy?.name ?? '',
    admittedByJobTitle: proposal.admittedBy?.jobTitle ?? '',
  };
}

export function toTrainingForm(
  training: TrainingResponseTraining,
  jobPositionId: string
): TrainingFormValues {
  const admission = training.records.find((record) => record.admission)?.admission ?? null;
  return {
    domain: training.domain,
    phase: training.phase,
    heldOn: training.heldOn,
    source: training.source,
    jobPositionId,
    employeeIds: training.records.map((record) => record.employee.id),
    durationMinutes: training.durationMinutes === null ? '' : String(training.durationMinutes),
    material: training.material ?? '',
    trainerName: training.trainer.name ?? '',
    trainerJobTitle: training.trainer.jobTitle ?? '',
    verifierName: training.verifier?.name ?? '',
    verifierJobTitle: training.verifier?.jobTitle ?? '',
    supplementaryReason: training.supplementaryReason ?? '',
    admittedOn: admission?.admittedOn ?? '',
    admittedByName: admission?.name ?? '',
    admittedByJobTitle: admission?.jobTitle ?? '',
    notes: training.notes ?? '',
    themesRevisionId: training.themesRevisionId,
    trainerSignerId: training.signers.trainer ?? '',
    verifierSignerId: training.signers.verifier ?? '',
    admitterSignerId: training.signers.admitter ?? '',
  };
}

export function toTrainingRequest(values: TrainingFormValues): TrainingRequest {
  const verifier =
    values.domain === 'ssm' && values.verifierName.trim()
      ? { name: values.verifierName.trim(), jobTitle: values.verifierJobTitle.trim() }
      : null;
  const admission =
    values.phase === 'workplace' && values.admittedByName.trim()
      ? {
          admittedOn: values.admittedOn,
          name: values.admittedByName.trim(),
          jobTitle: values.admittedByJobTitle.trim(),
        }
      : null;
  return {
    domain: values.domain,
    phase: values.phase,
    heldOn: values.heldOn,
    durationMinutes: values.durationMinutes.trim() ? Number(values.durationMinutes) : null,
    material: values.material.trim() || null,
    trainer: {
      name: values.trainerName.trim() || null,
      jobTitle: values.trainerJobTitle.trim() || null,
    },
    verifier,
    supplementaryReason:
      values.phase === 'supplementary' && values.supplementaryReason
        ? values.supplementaryReason
        : null,
    source: values.source,
    themesRevisionId: values.themesRevisionId,
    notes: values.notes.trim() || null,
    employeeIds: values.employeeIds,
    admission,
    // `signers` present asks the trainee too, whom the API finds; a training typed from paper
    // asks nobody.
    ...(values.source === 'app'
      ? {
          signers: {
            trainer: values.trainerSignerId || null,
            ...(verifier ? { verifier: values.verifierSignerId || null } : {}),
            ...(admission && values.domain === 'ssm'
              ? { admitter: values.admitterSignerId || null }
              : {}),
          },
        }
      : {}),
  };
}

const fieldOfIssue: Partial<Record<string, keyof TrainingFormValues>> = {
  domain: 'domain',
  phase: 'phase',
  heldOn: 'heldOn',
  durationMinutes: 'durationMinutes',
  material: 'material',
  'trainer.name': 'trainerName',
  'trainer.jobTitle': 'trainerJobTitle',
  'verifier.name': 'verifierName',
  'verifier.jobTitle': 'verifierJobTitle',
  supplementaryReason: 'supplementaryReason',
  source: 'source',
  notes: 'notes',
  employeeIds: 'employeeIds',
  admission: 'admittedByName',
  'admission.admittedOn': 'admittedOn',
  'admission.name': 'admittedByName',
  'admission.jobTitle': 'admittedByJobTitle',
  'signers.trainer': 'trainerSignerId',
  'signers.verifier': 'verifierSignerId',
  'signers.admitter': 'admitterSignerId',
};

const issueMessages: Partial<Record<keyof TrainingFormValues, string>> = {
  employeeIds:
    'Un participant nu mai este lucrător al clientului. Reîncarcă lista și alege din nou.',
  heldOn: 'O instruire se înregistrează după ce a avut loc.',
};

export function trainingIssueTarget(path: string): IssueTarget<TrainingFormValues> | undefined {
  const field = fieldOfIssue[path];
  return field && { field, message: issueMessages[field] };
}
