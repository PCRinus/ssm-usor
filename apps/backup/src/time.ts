import { z } from 'zod';

export const utc = z.iso
  .datetime({ offset: true })
  .regex(/T\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/);

export function micros(iso: string) {
  // Date.parse truncates the final three digits of PostgreSQL timestamps.
  const tail = /\.\d{3}(\d+)/.exec(iso)?.[1] ?? '';
  if (tail.length > 3) throw new RangeError('Timestamp exceeds database precision');
  return BigInt(Date.parse(iso)) * 1000n + BigInt(tail.padEnd(3, '0'));
}

export function precedes(first: string, second: string, daysAfterSecond = 0) {
  return micros(first) < micros(second) + BigInt(daysAfterSecond) * 86_400_000_000n;
}
