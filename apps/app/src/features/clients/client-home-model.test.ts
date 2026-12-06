import { describe, expect, it } from 'vitest';

import { clientOverviewRecord } from '@/test/records';

import { isNewClient, newClientRowStates, rowStates, todoRows } from './client-home-model';
import { sectionNeighbours } from './client-sections';

const day = (iso: string) => iso.slice(0, 10);

describe('what is to do for a client', () => {
  it('is nothing for a client whose work is done', () => {
    expect(todoRows(clientOverviewRecord(), day)).toEqual([]);
  });

  it('puts the waiting import first, then the overdue, the to-do and the plain facts', () => {
    const rows = todoRows(
      clientOverviewRecord({
        pendingSignatureCount: 1,
        riskZoneSuggestionCount: 2,
        training: {
          employeeCount: 6,
          untrainedCount: 1,
          overdueCount: 2,
          dueCount: 0,
          attentionCount: 3,
          nextDueOn: null,
        },
        import: {
          id: '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f',
          status: 'ready',
          openPartCount: 0,
          expiresAt: '2026-12-12T10:00:00+00:00',
        },
      }),
      day
    );
    expect(rows.map((row) => [row.key, row.tone])).toEqual([
      ['import', 'todo'],
      ['to-train', 'late'],
      ['risk-zones', 'todo'],
      ['signatures', 'plain'],
    ]);
    expect(rows[1]).toMatchObject({
      strong: '3 lucrători de instruit',
      after: ', dintre care 2 lucrători cu termenul instruirii depășit',
      target: { kind: 'workers', attention: 'toTrain' },
    });
    expect(`${rows[0]!.before}${rows[0]!.strong}${rows[0]!.after}`).toBe(
      'Importul din documentația veche e gata de verificat până pe 2026-12-12'
    );
  });

  it('names the contract ending only to an owner, who alone gets the contract', () => {
    const owner = clientOverviewRecord({ contract: { state: 'signed', endingWithin60Days: true } });
    expect(todoRows(owner, day).map((row) => row.key)).toEqual(['contract-ending']);
    expect(rowStates(owner).contract).toEqual({ tone: 'todo', text: 'se încheie curând' });
    expect(rowStates(clientOverviewRecord()).contract).toBeUndefined();
  });
});

describe('a new client', () => {
  const fresh = clientOverviewRecord({
    currentEmployeeCount: 0,
    lastTrainingHeldOn: null,
    documentation: {
      occupationalSafety: {
        state: 'none',
        issuedCount: 0,
        totalCount: 20,
        missingDataCount: 3,
        behindCount: 0,
      },
      fireSafety: {
        state: 'none',
        issuedCount: 0,
        totalCount: 24,
        missingDataCount: 0,
        behindCount: 0,
      },
    },
    missingData: { company: 1 },
  });

  it('is one with nothing filled in, whatever data is still missing', () => {
    expect(isNewClient(fresh)).toBe(true);
    expect(isNewClient({ ...fresh, fileCount: 1 })).toBe(false);
    expect(isNewClient(clientOverviewRecord())).toBe(false);
  });

  it('shows what is still empty in grey, not as a warning', () => {
    const states = newClientRowStates(fresh);
    expect(states.company).toEqual({ tone: 'blank', text: 'de completat' });
    expect(states.documents).toEqual({ tone: 'blank', text: 'de completat' });
    expect(states.workers).toEqual({ tone: 'fact', text: 'niciun lucrător' });
  });
});

describe('the neighbours of a client section', () => {
  it('lead from a data section to the rows beside it, the workplaces on the company page', () => {
    const { previous, next } = sectionNeighbours('fireSafetyMeans', true);
    expect(previous).toMatchObject({
      label: 'Puncte de lucru',
      page: 'details',
      hash: 'puncte-de-lucru',
    });
    expect(next).toMatchObject({ label: 'Posturi și riscuri' });
  });

  it('pass over the company page as one, though two rows lead to it', () => {
    const { previous, next } = sectionNeighbours('details', true);
    expect(previous).toBeNull();
    expect(next).toMatchObject({ label: 'Mijloace de apărare' });
  });

  it('skip the contract for a specialist', () => {
    expect(sectionNeighbours('fireSafetyDocuments', false).next).toMatchObject({
      label: 'Alte documente',
    });
    expect(sectionNeighbours('fireSafetyDocuments', true).next).toMatchObject({
      label: 'Contract',
    });
  });
});
