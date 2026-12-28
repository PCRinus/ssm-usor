import { builtInDocumentTypeKeySchema, trainingDomainSchema } from '@ssm-usor/contracts';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { z } from 'zod';

// Kept in the tab's session storage rather than in the address or the history state: it has to
// survive a reload and the moves between tabs, and the organization page and the settings, which
// are not under the client, still have to know which client to go back to.
const storageKey = 'ssm-usor:way-back';

// An old trip left open expires on its own, even if the user never dismissed the return bar.
export const wayBackLifetime = 60 * 60 * 1000;

// `document` goes back to one document of the client, the one generating again was refused for;
// `training-sheet` to the training tab of one employee, whose sheet could not be drawn up.
const wayBackSchema = z
  .object({
    userId: z.string(),
    clientId: z.uuid(),
    to: z.enum([
      'documents',
      'fire-safety-documents',
      'document',
      'client-contract',
      'lead-contract',
      'training-sheet',
    ]),
    typeKey: builtInDocumentTypeKeySchema.optional(),
    employeeId: z.uuid().optional(),
    domain: trainingDomainSchema.optional(),
    // The history entry the trip left from, so the way back can return to it instead of
    // adding a copy when the page it reached was opened from there.
    from: z.object({ index: z.number(), pathname: z.string() }).optional(),
    // The missing-data row that started or continued this trip, so the return bar skips it
    // when jumping to the next missing item.
    currentKey: z.string().optional(),
    // True when the trip left from the generate dialog rather than the on-page readiness list.
    fromDialog: z.boolean().optional(),
    startedAt: z.number(),
  })
  .refine((wayBack) => wayBack.to !== 'document' || wayBack.typeKey !== undefined)
  .refine(
    (wayBack) =>
      wayBack.to !== 'training-sheet' ||
      (wayBack.employeeId !== undefined && wayBack.domain !== undefined)
  );

export type WayBack = z.infer<typeof wayBackSchema>;

const listeners = new Set<() => void>();

function read() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function write(value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(storageKey);
    else sessionStorage.setItem(storageKey, value);
  } catch {
    // Without storage no toast offers the way back; the rows still lead to their fields.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const startWayBack = (wayBack: Omit<WayBack, 'startedAt'>) =>
  write(JSON.stringify({ ...wayBack, startedAt: Date.now() }));

export function useStartWayBack() {
  const router = useRouter();
  return (wayBack: Omit<WayBack, 'startedAt' | 'from'>) =>
    startWayBack({
      ...wayBack,
      from: {
        index: router.history.location.state.__TSR_index,
        pathname: router.state.location.pathname,
      },
    });
}

export const endWayBack = () => write(null);

function parse(raw: string | null, userId: string | undefined) {
  if (!raw) return null;
  try {
    const parsed = wayBackSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.userId !== userId) return null;
    return Date.now() - parsed.data.startedAt < wayBackLifetime ? parsed.data : null;
  } catch {
    return null;
  }
}

export const currentWayBack = (userId: string | undefined) => parse(read(), userId);

export function useWayBack(userId: string | undefined) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return parse(raw, userId);
}

export function useEndWayBackOutside(companyId: string, userId: string | undefined) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const wayBack = parse(raw, userId);
  const elsewhere = wayBack !== null && wayBack.clientId !== companyId;
  useEffect(() => {
    if (elsewhere) endWayBack();
  }, [elsewhere]);
}
