import { workAccidentSendingAnswers } from '@ssm-usor/contracts';
import { z } from 'zod';

export const sendingAnswerSchema = z.object({
  registrationNumber: z.string().max(150, 'Numărul de înregistrare are cel mult 150 de caractere.'),
  answer: z.union([z.enum(workAccidentSendingAnswers), z.literal('')]),
  answerNote: z.string().max(4000, 'Textul are cel mult 4000 de caractere.'),
});

export type SendingAnswerValues = z.infer<typeof sendingAnswerSchema>;

export const sendingAnswerPayload = (values: SendingAnswerValues) => ({
  registrationNumber: values.registrationNumber.trim() || null,
  answer: values.answer || null,
  answerNote: values.answerNote.trim() || null,
});
