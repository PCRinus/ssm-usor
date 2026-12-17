import { countOf, printedDate } from '@ssm-usor/contracts/romanian';

export const days = (count: number) => countOf(count, 'zi', 'zile');

export function inDays(daysLeft: number) {
  if (daysLeft === 0) return 'azi';
  if (daysLeft === 1) return 'mâine';
  return `în ${days(daysLeft)}`;
}

// The date stands beside "azi" and "mâine", which stop being true if the email is read later.
export const whenIn = (daysLeft: number, day: string) =>
  `${inDays(daysLeft)}, ${daysLeft > 1 ? 'pe ' : ''}${printedDate(day)}`;

export const ownerReason = (organizationName: string) =>
  `Primești acest email pentru că ești adminul organizației ${organizationName} în SSM Ușor.`;
