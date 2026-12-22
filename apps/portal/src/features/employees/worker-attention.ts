import { type TrainingDomain, trainingDomains } from '@ssm-usor/contracts';

import type { PortalClientEmployeesResponse } from '@/api/generated/api';
import type { WaitingSignature } from '@/features/signing/waiting-signatures';

export type Worker = PortalClientEmployeesResponse['items'][number];
type DomainsOnDay = { day: string; domains: TrainingDomain[] };

function byDay(worker: Worker, state: 'due' | 'overdue'): DomainsOnDay[] {
  const days = new Map<string, TrainingDomain[]>();
  for (const domain of trainingDomains) {
    const status = worker.training[domain];
    // Both states are computed from the day, so neither comes without one.
    if (status.state !== state || !status.dueOn) continue;
    days.set(status.dueOn, [...(days.get(status.dueOn) ?? []), domain]);
  }
  return [...days]
    .map(([day, domains]) => ({ day, domains }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

function attentionOf(worker: Worker, waiting: WaitingSignature[]) {
  return {
    overdue: byDay(worker, 'overdue'),
    untrained: trainingDomains.filter((domain) => worker.training[domain].state === 'untrained'),
    due: byDay(worker, 'due'),
    tests: trainingDomains.filter((domain) => worker.tests[domain].awaitingTest !== null),
    waiting: waiting.filter(({ employee }) => employee.id === worker.id),
  };
}

export type Attention = ReturnType<typeof attentionOf>;

const nothing = 5;

function rankOf({ overdue, untrained, due, tests, waiting }: Attention) {
  const first = [overdue, untrained, due, tests, waiting].findIndex(({ length }) => length > 0);
  return first === -1 ? nothing : first;
}

const firstDayOf = ({ overdue, due }: Attention) => (overdue[0] ?? due[0])?.day ?? '';

// The sort is stable, so equals stay in the API's order, by name.
export function byAttention(workers: Worker[], waiting: WaitingSignature[]) {
  const all = workers
    .map((worker) => ({ worker, attention: attentionOf(worker, waiting) }))
    .sort(
      (a, b) =>
        rankOf(a.attention) - rankOf(b.attention) ||
        firstDayOf(a.attention).localeCompare(firstDayOf(b.attention))
    );
  return {
    toSolve: all.filter(({ attention }) => rankOf(attention) !== nothing),
    upToDate: all.filter(({ attention }) => rankOf(attention) === nothing),
  };
}
