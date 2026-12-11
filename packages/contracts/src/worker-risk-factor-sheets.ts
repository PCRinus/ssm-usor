import { z } from 'zod';

/** The boxes of the exam request, in its order (H.G. 355/2007 annex 2). */
export const medicalExams = [
  'hiring',
  'periodic',
  'adaptation',
  'return_to_work',
  'special_surveillance',
  'on_request',
  'workplace_change',
  'other',
] as const;
export const medicalExamSchema = z.enum(medicalExams);
export type MedicalExam = z.infer<typeof medicalExamSchema>;

export const medicalExamLabels: Record<MedicalExam, string> = {
  hiring: 'angajare',
  periodic: 'control medical periodic',
  adaptation: 'adaptare',
  return_to_work: 'reluarea muncii',
  special_surveillance: 'supraveghere specială',
  on_request: 'la cerere',
  workplace_change: 'schimbarea locului de muncă',
  other: 'altele',
};

/** H.G. 355/2007 art. 15 and 16 (1) ask for the exam request; for the other exams it is a choice. */
export const examRequestRequired = (exam: MedicalExam) =>
  exam === 'hiring' || exam === 'workplace_change';

/**
 * Why no worker of the client can have their copy (ADR 048).
 *
 * - `risk_sheets_not_issued`: the client has no issued document 14; a draft does not count.
 * - `risk_sheets_form_changed`: it was issued on an earlier form of the sheet, so it is regenerated
 *   and issued first.
 * - The others name what the copy prints of the client today and the client lacks: the registered
 *   office's county, locality or street, the contact's phone, or the legal representative's name
 *   or role. Art. 8 (5) wants every rubric filled in.
 */
export const riskSheetCopyClientReasons = [
  'client_archived',
  'risk_sheets_not_issued',
  'risk_sheets_form_changed',
  'client_address_missing',
  'client_phone_missing',
  'client_representative_missing',
] as const;

/**
 * What only the exam request prints and the client lacks: a download that adds the request is
 * refused for it, one without the request is not.
 */
export const riskSheetCopyRequestReasons = ['client_caen_missing'] as const;

/**
 * - `risk_sheet_post_not_issued`: the issued document 14 has no sheet of the worker's post, which
 *   they took or the client added since.
 * - `risk_sheet_workplace_not_issued`: that sheet describes other workplaces than the worker's, who
 *   moved since.
 * - `employee_workplace_archived`: the worker's workplace is archived, so no sheet describes it; the
 *   worker is moved to a current one first.
 * - `employee_commute_missing`: nobody has said whether the worker commutes; art. 8 (5) wants the
 *   rubric answered, and a blank would read as „nu”.
 */
export const riskSheetCopyWorkerReasons = [
  'employee_terminated',
  'risk_sheet_post_not_issued',
  'employee_workplace_archived',
  'risk_sheet_workplace_not_issued',
  'employee_cnp_missing',
  'employee_commute_missing',
] as const;

export const riskSheetCopyReasons = [
  ...riskSheetCopyClientReasons,
  ...riskSheetCopyWorkerReasons,
] as const;
export type RiskSheetCopyClientReason = (typeof riskSheetCopyClientReasons)[number];
export type RiskSheetCopyWorkerReason = (typeof riskSheetCopyWorkerReasons)[number];
export type RiskSheetCopyReason = (typeof riskSheetCopyReasons)[number];
export type RiskSheetCopyRequestReason = (typeof riskSheetCopyRequestReasons)[number];

/** The batch has nobody to print: every current worker is left out, or the client has none. */
export const noRiskSheetCopiesReason = 'no_risk_sheet_copies';

export const employeeRiskSheetCopyResponseSchema = z.object({
  ready: z.boolean(),
  // Every reason that stands, in the order above; empty when ready.
  reasons: z.array(z.enum(riskSheetCopyReasons)),
  requestReasons: z.array(z.enum(riskSheetCopyRequestReasons)),
  // The date the issued document 14 carries; null while none is issued.
  issueDate: z.iso.date().nullable(),
  // The post's issued sheet has ionizing radiation: its special part prints blank, to fill in by
  // hand from the worker's dosimetry record.
  ionizingRadiation: z.boolean(),
});

export type EmployeeRiskSheetCopyResponse = z.infer<typeof employeeRiskSheetCopyResponseSchema>;

export const clientRiskSheetCopiesResponseSchema = z.object({
  // While any stands, nobody has a copy, `readyCount` is 0 and `leftOut` is empty.
  reasons: z.array(z.enum(riskSheetCopyClientReasons)),
  requestReasons: z.array(z.enum(riskSheetCopyRequestReasons)),
  issueDate: z.iso.date().nullable(),
  readyCount: z.int().min(0),
  // A copy among the ready ones prints the special part of ionizing radiation blank.
  ionizingRadiation: z.boolean(),
  // The current workers the file leaves out, by name.
  leftOut: z.array(
    z.object({
      employee: z.object({ id: z.uuid(), lastName: z.string(), firstName: z.string() }),
      jobPosition: z.object({ id: z.uuid(), name: z.string() }),
      reasons: z.array(z.enum(riskSheetCopyWorkerReasons)),
    })
  ),
});

export type ClientRiskSheetCopiesResponse = z.infer<typeof clientRiskSheetCopiesResponseSchema>;

const withRequest = z.stringbool().optional().meta({
  description:
    'Adds the exam request (annex 2). Always added for `hiring` and `workplace_change`, whatever this says.',
});

export const includesExamRequest = ({
  exam,
  withRequest,
}: {
  exam: MedicalExam;
  withRequest?: boolean;
}) => withRequest === true || examRequestRequired(exam);

export const employeeRiskSheetCopyQuerySchema = z.object({ exam: medicalExamSchema, withRequest });

export const clientRiskSheetCopiesQuerySchema = z.object({
  exam: medicalExamSchema.default('periodic'),
  withRequest,
});
