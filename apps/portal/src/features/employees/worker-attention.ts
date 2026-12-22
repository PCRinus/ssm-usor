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
    waiting,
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
  const waitingFor = new Map<string, WaitingSignature[]>();
  for (const each of waiting) {
    waitingFor.set(each.employee.id, [...(waitingFor.get(each.employee.id) ?? []), each]);
  }
  const all = workers
    .map((worker) => {
      const attention = attentionOf(worker, waitingFor.get(worker.id) ?? []);
      return { worker, attention, rank: rankOf(attention), firstDay: firstDayOf(attention) };
    })
    .sort((a, b) => a.rank - b.rank || a.firstDay.localeCompare(b.firstDay));
  return {
    toSolve: all.filter(({ rank }) => rank !== nothing),
    upToDate: all.filter(({ rank }) => rank === nothing),
  };
}
