import {
  type DocumentSet,
  halfYearPeriod,
  maxFirstFireDecisionNumber,
  periodHalf,
  periodOfDay,
  periodYear,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { GenerateDocumentsRequest } from '@/api/generated/api';
import { isoToDate, todayIso } from '@/lib/dates';

// The occupational safety set numbers five decisions one after another; the fire-safety set
// numbers nine by their places in the binder, so its first number leaves room for the ninth.
const maxFirstDecisionNumber: Record<DocumentSet, number> = {
  occupational_safety: 9995,
  fire_safety: maxFirstFireDecisionNumber,
};

// Form values are strings so inputs stay controlled; the API request is derived on submit.
export function generateDocumentsFormSchema(set: DocumentSet) {
  const max = maxFirstDecisionNumber[set];
  const outOfRange = `Introdu un număr între 1 și ${max}.`;
  return z.object({
    issueDate: z
      .string()
      .refine((value) => isoToDate(value) !== undefined, 'Alege data documentelor.'),
    firstDecisionNumber: z
      .string()
      .trim()
      .regex(/^\d{1,4}$/, outOfRange)
      .refine((value) => Number(value) >= 1 && Number(value) <= max, { message: outOfRange }),
    // Asked only when the set holds a dated type for this client; otherwise they keep their
    // defaults.
    periodYear: z
      .string()
      .trim()
      .regex(/^\d{4}$/, periodOutOfRange)
      .refine((value) => Number(value) >= 2000 && Number(value) <= 2100, {
        message: periodOutOfRange,
      }),
    periodHalf: z.enum(['1', '2']),
  });
}

const periodOutOfRange = 'Introdu un an între 2000 și 2100.';

export function currentHalfYear() {
  const period = periodOfDay(todayIso());
  return {
    periodYear: String(periodYear(period)),
    periodHalf: periodHalf(period) === 1 ? ('1' as const) : ('2' as const),
  };
}

export type GenerateDocumentsFormValues = z.infer<ReturnType<typeof generateDocumentsFormSchema>>;

export function toGenerateDocumentsRequest(
  values: GenerateDocumentsFormValues,
  { asksFirstNumber, asksPeriod }: { asksFirstNumber: boolean; asksPeriod: boolean }
): GenerateDocumentsRequest {
  return {
    issueDate: values.issueDate,
    ...(asksFirstNumber ? { firstDecisionNumber: Number(values.firstDecisionNumber) } : {}),
    ...(asksPeriod
      ? {
          period: halfYearPeriod(Number(values.periodYear), values.periodHalf === '1' ? 1 : 2),
        }
      : {}),
  };
}
