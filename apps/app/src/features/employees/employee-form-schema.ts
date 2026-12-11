import {
  type BloodGroup,
  bloodGroups,
  commuteMeans,
  commuteMeansOtherMaxLength,
  commuteMinutesRange,
  decodeCnp,
  employeeTextLimits,
  inCommuteMinutesRange,
  isValidCnpInput,
  normalizeCnp,
  type RhFactor,
  rhFactors,
} from '@ssm-usor/contracts';
import type { HelpTopic } from '@ssm-usor/help-topics/topics';
import type { FieldError } from 'react-hook-form';
import { z } from 'zod';

import type {
  CreateEmployeeRequest,
  EmployeeResponse,
  UpdateEmployeeRequest,
} from '@/api/generated/api';
import { isOptionalIsoDate, isoToDate } from '@/lib/dates';
import { optionalPhoneField } from '@/lib/phone';

export const employeeMessages = {
  cnpInvalid: 'CNP invalid. Verifică cele 13 cifre, data nașterii și cifra de control.',
  cnpTaken: 'Un lucrător actual al clientului are deja acest CNP.',
  numberTaken: 'Un lucrător actual al clientului are deja această marcă.',
  bornAfterHire: 'Data nașterii trebuie să fie înaintea datei angajării.',
  birthNotInCnp: 'Data nașterii nu corespunde cu CNP-ul.',
} as const;

// The rule behind a message, when the message alone does not say why.
const messageTopics: Partial<Record<string, HelpTopic>> = {
  [employeeMessages.cnpInvalid]: 'angajati.cnp-invalid',
  [employeeMessages.cnpTaken]: 'angajati.duplicat',
  [employeeMessages.numberTaken]: 'angajati.duplicat',
  [employeeMessages.bornAfterHire]: 'angajati.data-nasterii',
  [employeeMessages.birthNotInCnp]: 'angajati.data-nasterii',
};

export function employeeErrorHelp(error: FieldError | undefined) {
  return error?.message ? messageTopics[error.message] : undefined;
}

// Form values are strings so inputs stay controlled; the API request is derived on submit.
const optionalText = (max: number, message: string) => z.string().trim().max(max, message);
const limitedText = (name: keyof typeof employeeTextLimits, message: (max: number) => string) =>
  optionalText(employeeTextLimits[name][1], message(employeeTextLimits[name][1]));
const isoDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export const employeeFormSchema = z
  .object({
    lastName: z
      .string()
      .trim()
      .min(employeeTextLimits.lastName[0], 'Introdu numele de familie.')
      .max(
        employeeTextLimits.lastName[1],
        `Numele poate avea cel mult ${employeeTextLimits.lastName[1]} de caractere.`
      ),
    firstName: z
      .string()
      .trim()
      .min(employeeTextLimits.firstName[0], 'Introdu prenumele.')
      .max(
        employeeTextLimits.firstName[1],
        `Prenumele poate avea cel mult ${employeeTextLimits.firstName[1]} de caractere.`
      ),
    cnp: z
      .string()
      .trim()
      .refine((value) => value === '' || isValidCnpInput(value), employeeMessages.cnpInvalid),
    employeeNumber: limitedText(
      'employeeNumber',
      (max) => `Marca poate avea cel mult ${max} de caractere.`
    ),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, 'Adresa de email este prea lungă.')
      .refine(
        (value) => value === '' || z.email().safeParse(value).success,
        'Introdu o adresă de email validă.'
      ),
    phone: optionalPhoneField,
    // The id of one of the client's job positions (ADR 006).
    jobPosition: z.uuid('Alege postul de lucru.'),
    jobTitle: z
      .string()
      .trim()
      .min(
        employeeTextLimits.jobTitle[0],
        `Introdu funcția din contract (cel puțin ${employeeTextLimits.jobTitle[0]} caractere).`
      )
      .max(
        employeeTextLimits.jobTitle[1],
        `Funcția poate avea cel mult ${employeeTextLimits.jobTitle[1]} de caractere.`
      ),
    contractNumber: optionalText(50, 'Numărul contractului poate avea cel mult 50 de caractere.'),
    hiredAt: z.string().regex(isoDate, 'Alege data angajării.'),
    birthDate: z.string().refine(isOptionalIsoDate, 'Alege o dată validă.'),
    birthPlace: limitedText(
      'birthPlace',
      (max) => `Locul nașterii poate avea cel mult ${max} de caractere.`
    ),
    homeAddress: limitedText(
      'homeAddress',
      (max) => `Domiciliul poate avea cel mult ${max} de caractere.`
    ),
    residenceAddress: limitedText(
      'residenceAddress',
      (max) => `Adresa poate avea cel mult ${max} de caractere.`
    ),
    bloodGroup: z
      .string()
      .refine(
        (value) => value === '' || (bloodGroups as readonly string[]).includes(value),
        'Alege o grupă sanguină din listă.'
      ),
    rhFactor: z
      .string()
      .refine(
        (value) => value === '' || (rhFactors as readonly string[]).includes(value),
        'Alege factorul Rh din listă.'
      ),
    notes: optionalText(2000, 'Observațiile pot avea cel mult 2000 de caractere.'),
    workplaceId: z.string(),
    qualification: limitedText(
      'qualification',
      (max) => `Calificarea poate avea cel mult ${max} de caractere.`
    ),
    education: limitedText('education', (max) => `Studiile pot avea cel mult ${max} de caractere.`),
    authorizations: optionalText(500, 'Autorizațiile pot avea cel mult 500 de caractere.'),
    commuteRoute: limitedText(
      'commuteRoute',
      (max) => `Traseul poate avea cel mult ${max} de caractere.`
    ),
    commuteMeans: z.array(z.enum(commuteMeans)),
    commuteMeansOther: optionalText(
      commuteMeansOtherMaxLength,
      `Mijlocul de transport scris de tine poate avea cel mult ${commuteMeansOtherMaxLength} de caractere.`
    ),
    commuteMinutes: z
      .string()
      .trim()
      .regex(/^([0-9]{1,3})?$/, 'Introdu durata în minute, un număr întreg.')
      .refine(
        (value) => value === '' || inCommuteMinutesRange(Number(value)),
        `Durata trebuie să fie între ${commuteMinutesRange.min} și ${commuteMinutesRange.max} de minute.`
      ),
  })
  .superRefine((values, ctx) => {
    const birthDate = isoToDate(values.birthDate) ? values.birthDate : '';
    if (birthDate && values.hiredAt && birthDate >= values.hiredAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['birthDate'],
        message: employeeMessages.bornAfterHire,
      });
    }
    // Same rule as the API: the CNP encodes the birth date for Romanian citizens.
    const encoded = birthDateFromCnp(values.cnp);
    if (encoded && birthDate && birthDate !== encoded) {
      ctx.addIssue({
        code: 'custom',
        path: ['birthDate'],
        message: employeeMessages.birthNotInCnp,
      });
    }
  });

export type EmployeeFormValues = z.infer<typeof employeeFormSchema>;

export const emptyEmployeeForm: EmployeeFormValues = {
  lastName: '',
  firstName: '',
  cnp: '',
  employeeNumber: '',
  email: '',
  phone: '',
  jobPosition: '',
  jobTitle: '',
  contractNumber: '',
  hiredAt: '',
  birthDate: '',
  birthPlace: '',
  homeAddress: '',
  residenceAddress: '',
  bloodGroup: '',
  rhFactor: '',
  notes: '',
  workplaceId: '',
  qualification: '',
  education: '',
  authorizations: '',
  commuteRoute: '',
  commuteMeans: [],
  commuteMeansOther: '',
  commuteMinutes: '',
};

export type Employee = EmployeeResponse['employee'];

export function toEmployeeForm(employee: Employee): EmployeeFormValues {
  return {
    lastName: employee.lastName,
    firstName: employee.firstName,
    cnp: employee.cnp ?? '',
    employeeNumber: employee.employeeNumber ?? '',
    email: employee.email ?? '',
    phone: employee.phone ?? '',
    jobPosition: employee.jobPosition.id,
    jobTitle: employee.jobTitle,
    contractNumber: employee.contractNumber ?? '',
    hiredAt: employee.hiredAt,
    birthDate: employee.birthDate ?? '',
    birthPlace: employee.birthPlace ?? '',
    homeAddress: employee.homeAddress ?? '',
    residenceAddress: employee.residenceAddress ?? '',
    bloodGroup: employee.bloodGroup ?? '',
    rhFactor: employee.rhFactor ?? '',
    notes: employee.notes ?? '',
    workplaceId: employee.workplace?.id ?? '',
    qualification: employee.qualification ?? '',
    education: employee.education ?? '',
    authorizations: employee.authorizations ?? '',
    commuteRoute: employee.commuteRoute ?? '',
    commuteMeans: employee.commuteMeans,
    commuteMeansOther: employee.commuteMeansOther ?? '',
    commuteMinutes: employee.commuteMinutes?.toString() ?? '',
  };
}

// The birth date encoded in a valid CNP, or null when absent, invalid, or not encoded.
export function birthDateFromCnp(input: string) {
  if (!isValidCnpInput(input)) return null;
  return decodeCnp(normalizeCnp(input)!).birthDate;
}

const textOrNull = (value: string) => (value ? value : null);

export function toCreateEmployeeRequest(values: EmployeeFormValues): CreateEmployeeRequest {
  return {
    jobPositionId: values.jobPosition,
    lastName: values.lastName,
    firstName: values.firstName,
    cnp: values.cnp ? normalizeCnp(values.cnp) : null,
    employeeNumber: textOrNull(values.employeeNumber),
    email: textOrNull(values.email),
    phone: textOrNull(values.phone),
    jobTitle: values.jobTitle,
    contractNumber: textOrNull(values.contractNumber),
    hiredAt: values.hiredAt,
    birthDate: textOrNull(values.birthDate),
    birthPlace: textOrNull(values.birthPlace),
    homeAddress: textOrNull(values.homeAddress),
    residenceAddress: textOrNull(values.residenceAddress),
    bloodGroup: values.bloodGroup ? (values.bloodGroup as BloodGroup) : null,
    rhFactor: values.rhFactor ? (values.rhFactor as RhFactor) : null,
    notes: textOrNull(values.notes),
    workplaceId: textOrNull(values.workplaceId),
    qualification: textOrNull(values.qualification),
    education: textOrNull(values.education),
    authorizations: textOrNull(values.authorizations),
    commuteRoute: textOrNull(values.commuteRoute),
    commuteMeans: values.commuteMeans,
    commuteMeansOther: textOrNull(values.commuteMeansOther),
    commuteMinutes: values.commuteMinutes === '' ? null : Number(values.commuteMinutes),
  };
}

// An unchanged workplace is left out, so the stored one stays even after it was archived,
// which the API refuses when it is sent.
export function toUpdateEmployeeRequest(
  values: EmployeeFormValues,
  employee: Employee
): UpdateEmployeeRequest {
  const { workplaceId, jobPositionId, ...request } = toCreateEmployeeRequest(values);
  // A former employee may hold a position archived since; sent again, it would be refused.
  return {
    ...request,
    ...(jobPositionId === employee.jobPosition.id ? {} : { jobPositionId }),
    ...(workplaceId === (employee.workplace?.id ?? null) ? {} : { workplaceId }),
  };
}
